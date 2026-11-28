import { BadRequestException, Body, Controller, Injectable, Logger, Module, Param, Post } from '@nestjs/common';
import axios from 'axios';
import { config } from '../common/config';
import { Roles, SchoolId, STAFF } from '../common/auth';
import { parse, z } from '../common/validate';
import { AnalyticsModule, AnalyticsService, StudentResult } from './analytics.module';

export type Comments = { classTeacher: string; principal: string };

const pick = <T>(xs: T[], seed: string) => xs[[...seed].reduce((a, c) => a + c.charCodeAt(0), 0) % xs.length];

@Injectable()
export class AiService {
  private log = new Logger('AI');
  get enabled() { return !!config.ai.anthropicKey; }

  /** Report-form comments. Rule-based by default (instant, free, offline); uses Claude when a key is configured and `useLlm` is set. */
  async comments(s: StudentResult, maxPoints: number, useLlm = false): Promise<Comments> {
    if (useLlm && this.enabled) {
      try { return await this.llmComments(s, maxPoints); } catch (e: any) { this.log.warn(`LLM comment failed, using rules: ${e?.message}`); }
    }
    return this.ruleComments(s, maxPoints);
  }

  ruleComments(s: StudentResult, maxPoints: number): Comments {
    const first = s.name.split(' ')[0];
    const sat = s.subjects.filter((x) => !x.absent && x.percent !== null);
    const best = [...sat].sort((a, b) => b.percent! - a.percent!)[0];
    const worst = [...sat].sort((a, b) => a.percent! - b.percent!)[0];
    const ratio = maxPoints ? s.meanPoints / maxPoints : 0;
    const dev = s.deviation;

    const level =
      ratio >= 0.85 ? pick([`Excellent work, ${first}.`, `Outstanding performance, ${first}.`, `${first} has done exceptionally well.`], s.studentId)
      : ratio >= 0.65 ? pick([`Good work, ${first}.`, `${first} is performing well.`, `A commendable effort, ${first}.`], s.studentId)
      : ratio >= 0.45 ? pick([`Fair performance, ${first}.`, `${first} has potential to do much better.`, `An average result, ${first}.`], s.studentId)
      : pick([`${first} needs to put in much more effort.`, `This result is below ${first}'s ability.`, `${first} must work harder.`], s.studentId);

    const trend = dev === null ? ''
      : dev >= 0.5 ? ` Great improvement of ${dev.toFixed(2)} points — keep it up.`
      : dev <= -0.5 ? ` Performance dropped by ${Math.abs(dev).toFixed(2)} points; we need to find out why.`
      : ' Performance is steady.';

    const focus = worst && best && worst.subjectId !== best.subjectId
      ? ` Strongest in ${best.name}; focus more on ${worst.name}.` : '';

    const classTeacher = `${level}${trend}${focus}`.trim();
    const principal =
      ratio >= 0.85 ? pick(['Excellent. Maintain this standard.', 'Superb results. Aim even higher.'], s.admNo)
      : ratio >= 0.65 ? pick(['Good. You can reach the top grade with consistency.', 'Well done. Keep pushing.'], s.admNo)
      : ratio >= 0.45 ? pick(['Fair. Set clear targets and work towards them.', 'You can do better. Seek help from teachers.'], s.admNo)
      : pick(['Serious improvement is needed. Parents, please see the class teacher.', 'Below expectations. A study plan is required.'], s.admNo);
    return { classTeacher, principal };
  }

  private async llmComments(s: StudentResult, maxPoints: number): Promise<Comments> {
    const summary = {
      name: s.name.split(' ')[0], meanGrade: s.meanGrade, meanPoints: s.meanPoints, maxPoints, deviation: s.deviation,
      position: `${s.streamPosition}/${s.streamSize}`, subjects: s.subjects.map((x) => ({ subject: x.name, grade: x.grade, percent: x.percent })),
    };
    const text = await this.ask(
      `You write short, encouraging but honest report-form comments for Kenyan schools. Reply ONLY with JSON {"classTeacher": "...", "principal": "..."}. classTeacher: max 35 words, mention one strength and one subject to improve. principal: max 15 words.`,
      JSON.stringify(summary), 300,
    );
    const json = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    if (!json.classTeacher || !json.principal) throw new Error('Bad JSON');
    return json;
  }

  /** Generates multiple-choice questions for a topic (needs ANTHROPIC_API_KEY). */
  async generateQuiz(subject: string, topic: string, classLevel: string, count: number) {
    if (!this.enabled) throw new BadRequestException('AI is not configured. Set ANTHROPIC_API_KEY on the server.');
    const text = await this.ask(
      'You create accurate multiple-choice questions aligned to the Kenyan curriculum (CBC/KCSE). Reply ONLY with a JSON array of objects: {"text": string, "options": [4 strings], "answerIndex": 0-3, "explanation": string}.',
      `Subject: ${subject}\nTopic: ${topic}\nClass: ${classLevel}\nNumber of questions: ${count}`, 3000,
    );
    const arr = JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1));
    return (arr as any[]).filter((q) => q.text && Array.isArray(q.options) && q.options.length >= 2 && Number.isInteger(q.answerIndex));
  }

  private async ask(system: string, user: string, maxTokens: number): Promise<string> {
    const r = await axios.post('https://api.anthropic.com/v1/messages', {
      model: config.ai.model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }],
    }, {
      headers: { 'x-api-key': config.ai.anthropicKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      timeout: 60000,
    });
    return (r.data.content ?? []).map((c: any) => c.text ?? '').join('');
  }
}

@Controller('ai')
@Roles(...STAFF)
export class AiController {
  constructor(private ai: AiService, private analytics: AnalyticsService) {}

  @Post('status')
  status() { return { llm: this.ai.enabled, model: this.ai.enabled ? config.ai.model : null }; }

  /** Preview generated comments for every student in an exam. */
  @Post('comments/:examId')
  async comments(@SchoolId() sid: string, @Param('examId') examId: string, @Body() b: unknown) {
    const d = parse(z.object({ streamId: z.string().uuid().optional(), useLlm: z.boolean().default(false) }), b ?? {});
    const r = await this.analytics.computeResults(sid, examId);
    const max = Math.max(...r.bands.map((x) => x.points));
    const list = d.streamId ? r.students.filter((s) => s.streamId === d.streamId) : r.students;
    const out = [];
    for (const s of list) out.push({ studentId: s.studentId, name: s.name, meanGrade: s.meanGrade, ...(await this.ai.comments(s, max, d.useLlm)) });
    return out;
  }

  @Post('generate-quiz')
  generate(@Body() b: unknown) {
    const d = parse(z.object({ subject: z.string(), topic: z.string(), classLevel: z.string(), count: z.number().int().min(1).max(20).default(5) }), b);
    return this.ai.generateQuiz(d.subject, d.topic, d.classLevel, d.count);
  }
}

@Module({ imports: [AnalyticsModule], providers: [AiService], controllers: [AiController], exports: [AiService] })
export class AiModule {}
