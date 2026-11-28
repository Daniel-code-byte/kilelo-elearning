import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../api.dart';
import '../widgets.dart';

/// Student learning: lessons by subject and auto-marked quizzes.
class LearnScreen extends StatefulWidget {
  const LearnScreen({super.key});
  @override
  State<LearnScreen> createState() => _LearnScreenState();
}

class _LearnScreenState extends State<LearnScreen> {
  late Future<List<dynamic>> future = _load();
  Future<List<dynamic>> _load() => Future.wait([Api.instance.get('/elearning/lessons'), Api.instance.get('/elearning/quizzes')]);

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 2,
      child: Column(children: [
        const TabBar(labelColor: navy, indicatorColor: gold, tabs: [Tab(text: 'Lessons'), Tab(text: 'Quizzes')]),
        Expanded(
          child: FutureBuilder<List<dynamic>>(
            future: future,
            builder: (context, snap) {
              if (snap.connectionState != ConnectionState.done) return const Loading();
              if (snap.hasError) return ErrorView(snap.error.toString(), () => setState(() => future = _load()));
              final lessons = (snap.data![0] as List).cast<Map<String, dynamic>>();
              final quizzes = (snap.data![1] as List).cast<Map<String, dynamic>>();
              return TabBarView(children: [
                lessons.isEmpty ? const Center(child: Text('No lessons yet')) : ListView(padding: const EdgeInsets.all(12), children: [
                  for (final l in lessons)
                    Card(
                      margin: const EdgeInsets.only(bottom: 8),
                      child: ListTile(
                        title: Text(l['title'] as String, style: const TextStyle(fontWeight: FontWeight.w600)),
                        subtitle: Text('${l['subject']['name']}${l['topic'] != null ? ' • ${l['topic']['name']}' : ''}'),
                        trailing: l['completed'] == true ? const Icon(Icons.check_circle, color: Colors.green) : const Icon(Icons.chevron_right),
                        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => LessonScreen(id: l['id'] as String))).then((_) => setState(() => future = _load())),
                      ),
                    ),
                ]),
                quizzes.isEmpty ? const Center(child: Text('No quizzes yet')) : ListView(padding: const EdgeInsets.all(12), children: [
                  for (final q in quizzes)
                    Card(
                      margin: const EdgeInsets.only(bottom: 8),
                      child: ListTile(
                        title: Text(q['title'] as String, style: const TextStyle(fontWeight: FontWeight.w600)),
                        subtitle: Text('${q['subject']['name']} • ${q['questionCount']} questions'),
                        trailing: q['bestPercent'] == null ? const Text('NEW', style: TextStyle(color: gold, fontWeight: FontWeight.w700)) : Text('${q['bestPercent']}%', style: const TextStyle(fontWeight: FontWeight.w700)),
                        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => QuizScreen(id: q['id'] as String))).then((_) => setState(() => future = _load())),
                      ),
                    ),
                ]),
              ]);
            },
          ),
        ),
      ]),
    );
  }
}

class LessonScreen extends StatelessWidget {
  final String id;
  const LessonScreen({super.key, required this.id});

  /// Renders lesson markdown as simple styled text (headings, bullets, quotes).
  List<Widget> _render(String md) {
    final out = <Widget>[];
    for (final raw in md.split('\n')) {
      final line = raw.trimRight();
      if (line.trim().isEmpty) { out.add(const SizedBox(height: 6)); continue; }
      final clean = line.replaceAll('**', '').replaceAll('`', '');
      if (line.startsWith('# ')) {
        out.add(Text(clean.substring(2), style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: navy)));
      } else if (line.startsWith('## ')) {
        out.add(Padding(padding: const EdgeInsets.only(top: 8), child: Text(clean.substring(3), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: navy))));
      } else if (line.startsWith('> ')) {
        out.add(Container(margin: const EdgeInsets.symmetric(vertical: 6), padding: const EdgeInsets.all(10), decoration: const BoxDecoration(color: Color(0xFFFDF8EC), border: Border(left: BorderSide(color: gold, width: 4))), child: Text(clean.substring(2))));
      } else if (RegExp(r'^\s*[-*]\s').hasMatch(line)) {
        out.add(Padding(padding: const EdgeInsets.only(left: 8, top: 2), child: Text('•  ${clean.replaceFirst(RegExp(r'^\s*[-*]\s'), '')}', style: const TextStyle(height: 1.5))));
      } else {
        out.add(Text(clean, style: const TextStyle(height: 1.6)));
      }
    }
    return out;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Lesson')),
      body: FutureBuilder<dynamic>(
        future: Api.instance.get('/elearning/lessons/$id'),
        builder: (context, snap) {
          if (snap.connectionState != ConnectionState.done) return const Loading();
          if (snap.hasError) return Center(child: Text(snap.error.toString()));
          final l = snap.data as Map<String, dynamic>;
          return ListView(padding: const EdgeInsets.all(16), children: [
            Text('${l['subject']['name']}'.toUpperCase(), style: const TextStyle(color: gold, fontSize: 12, letterSpacing: 1)),
            const SizedBox(height: 8),
            if (l['videoUrl'] != null)
              OutlinedButton.icon(onPressed: () => launchUrl(Uri.parse(l['videoUrl'] as String), mode: LaunchMode.externalApplication), icon: const Icon(Icons.play_circle), label: const Text('Watch video')),
            ..._render(l['content'] as String),
            if (l['attachmentUrl'] != null)
              TextButton.icon(onPressed: () => launchUrl(Uri.parse(l['attachmentUrl'] as String), mode: LaunchMode.externalApplication), icon: const Icon(Icons.download), label: const Text('Download notes')),
            const SizedBox(height: 16),
            FilledButton(onPressed: () async { await Api.instance.post('/elearning/lessons/$id/complete'); if (context.mounted) toast(context, 'Marked as done ✓'); }, child: const Text('Mark as done')),
            for (final q in (l['quizzes'] as List))
              Padding(padding: const EdgeInsets.only(top: 8), child: OutlinedButton(onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => QuizScreen(id: q['id'] as String))), child: Text('Take quiz: ${q['title']}'))),
          ]);
        },
      ),
    );
  }
}

class QuizScreen extends StatefulWidget {
  final String id;
  const QuizScreen({super.key, required this.id});
  @override
  State<QuizScreen> createState() => _QuizScreenState();
}

class _QuizScreenState extends State<QuizScreen> {
  Map<String, dynamic>? quiz;
  final answers = <int, int>{};
  Map<String, dynamic>? result;
  String? error;

  @override
  void initState() {
    super.initState();
    Api.instance.get('/elearning/quizzes/${widget.id}').then((q) => setState(() => quiz = q as Map<String, dynamic>)).catchError((e) => setState(() => error = e.toString()));
  }

  Future<void> submit() async {
    final qs = quiz!['questions'] as List;
    try {
      final r = await Api.instance.post('/elearning/quizzes/${widget.id}/attempt', {'answers': [for (var i = 0; i < qs.length; i++) answers[i] ?? -1]});
      setState(() => result = r as Map<String, dynamic>);
    } catch (e) {
      if (mounted) toast(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (error != null) return Scaffold(appBar: AppBar(), body: Center(child: Text(error!)));
    if (quiz == null) return Scaffold(appBar: AppBar(), body: const Loading());
    final qs = (quiz!['questions'] as List).cast<Map<String, dynamic>>();
    return Scaffold(
      appBar: AppBar(title: Text(quiz!['title'] as String)),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        if (result != null)
          Card(child: Padding(padding: const EdgeInsets.all(20), child: Column(children: [
            Text('${result!['percent']}%', style: const TextStyle(fontSize: 40, fontWeight: FontWeight.w800, color: navy)),
            Text('${result!['score']} of ${result!['total']} correct'),
          ]))),
        for (var i = 0; i < qs.length; i++) ...[
          const SizedBox(height: 12),
          Section(
            title: '${i + 1}. ${qs[i]['text']}',
            child: Column(children: [
              for (var k = 0; k < (qs[i]['options'] as List).length; k++)
                _option(i, k, (qs[i]['options'] as List)[k] as String),
              if (result != null && (result!['results'] as List)[i]['explanation'] != null)
                Container(margin: const EdgeInsets.only(top: 8), padding: const EdgeInsets.all(10), width: double.infinity, color: const Color(0xFFFDF8EC), child: Text((result!['results'] as List)[i]['explanation'] as String)),
            ]),
          ),
        ],
        const SizedBox(height: 16),
        result == null
            ? FilledButton(onPressed: answers.isEmpty ? null : submit, child: const Text('Submit answers'))
            : OutlinedButton(onPressed: () => setState(() { result = null; answers.clear(); }), child: const Text('Try again')),
      ]),
    );
  }

  Widget _option(int i, int k, String text) {
    Color? bgc;
    if (result != null) {
      final r = (result!['results'] as List)[i] as Map<String, dynamic>;
      if (k == r['correct']) {
        bgc = Colors.green.shade50;
      } else if (k == r['chosen']) {
        bgc = Colors.red.shade50;
      }
    } else if (answers[i] == k) {
      bgc = const Color(0xFFEEF2F8);
    }
    return Container(
      margin: const EdgeInsets.only(bottom: 6),
      decoration: BoxDecoration(color: bgc, borderRadius: BorderRadius.circular(10), border: Border.all(color: answers[i] == k ? navy : const Color(0xFFE2E8F0))),
      child: ListTile(
        dense: true,
        title: Text('${'ABCDEF'[k]}. $text'),
        onTap: result != null ? null : () => setState(() => answers[i] = k),
      ),
    );
  }
}
