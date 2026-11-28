# Kilelo

**Take every learner to the peak.** Kilelo is a school platform for Kenyan schools. It covers exam analytics, CBC assessment, e-learning, M-Pesa fees, attendance and parent communication. It's built to compete with Zeraki Analytics, Learning and Finance in one product.

| Folder | What it is | Stack |
|---|---|---|
| `backend/` | REST API, multi-school | NestJS 10 · Drizzle ORM · PostgreSQL 16 |
| `web/` | Staff dashboard, parent/student portal, landing page | Next.js 15 · Tailwind · Recharts |
| `mobile/` | Parent, student and offline teacher app | Flutter 3 |
| `tools/biometric-bridge/` | Pushes ZKTeco (K40) punches to Kilelo | Node |

## Features

**Analytics (8-4-4 and CBC/CBE)**
- Mean points and grades. 8-4-4 uses the best 7 subjects; CBC uses the 8-level EE1 to BE2 scale.
- Stream and overall positions, plus subject positions.
- Value-added (deviation) compared with the previous exam.
- Subject analysis by stream, stream comparison, gender analysis, grade distribution, most improved and biggest drops.
- Entry-progress tracker per teacher and subject. Grading scales can be edited.
- Report forms as PDF, one per student or bulk for a stream: trend chart, AI remarks, fee balance and next-term date.
- Merit list PDF and SMS or WhatsApp results to parents.
- **At-risk early warning** from grade drops, attendance and fee balance.
- **AI remarks.** The rule engine runs instantly and offline. Claude can be used optionally when `ANTHROPIC_API_KEY` is set.

**CBC competency assessment.** Strand-level records using EE1 to BE2 with comments.

**E-learning**
- Lessons with notes, video, low-data mode and attachments.
- Auto-marked quizzes with explanations. Quizzes can be generated with AI.
- Assignments with submissions and marking.
- **Recommendations.** Weak topics and subjects are linked to matching lessons and quizzes.

**Fees and M-Pesa**
- Fee structures and one-click billing.
- Daraja **STK push** from the parent app.
- **C2B paybill auto-matching** by admission number. An "unmatched" queue holds payments with a wrong account number.
- Cash, bank and cheque payments, plus PDF receipts, statements and balance lists.
- SMS receipts and balance reminders.

**Attendance**
- Daily registers with SMS alerts to parents of absent learners.
- Biometric devices connect through an API key and the bridge. Punches after a set time are marked late.
- Summary and trend reports.

**Communication.** Africa's Talking SMS and the WhatsApp Cloud API. Audiences are all parents, a class, a stream, staff or custom numbers. Every message is logged.

**Switching from Zeraki.** Upload Excel/CSV exports of students and marks. Kilelo detects the columns ("ADM NO", "3E", "78A", "X"), shows a preview first and reports errors per row.

**Offline teacher app.** Teachers enter marks and attendance with no network. Sync is last-write-wins.

**Multi-school SaaS**
- Schools register themselves and get a 30-day trial.
- Plans, plus a super-admin console with an "act as school" option.
- Role-based access: Admin, Principal, Teacher, Bursar, Parent, Student, enforced in the API.
- Teachers can enter marks only for the subjects and streams assigned to them.

## Run locally

Requirements: Node 20+ and PostgreSQL 16.

```bash
# 1. API
cd backend
cp .env.example .env            # edit DATABASE_URL if needed
npm install
createdb kilelo                 # or: psql -c "create database kilelo"
npm run db:migrate
npm run db:seed                 # demo school (optional)
npm run dev                     # http://localhost:4000/api

# 2. Web
cd ../web
cp .env.example .env.local
npm install
npm run dev                     # http://localhost:3000
```

Or use Docker: `docker compose up -d --build`, then `docker compose exec api npx ts-node src/db/seed.ts`.

### Demo logins (after seeding)
| Who | Login | Password |
|---|---|---|
| School admin | admin@demo.kilelo.app | Kilelo@2026 |
| Teacher (ENG/KIS/CRE…) | teacher@demo.kilelo.app | Kilelo@2026 |
| Bursar | bursar@demo.kilelo.app | Kilelo@2026 |
| Super admin | super@kilelo.app | Kilelo@2026 |
| Parent | 0712000001 · school code `demo` | 123456 |
| Student | 3001 · school code `demo` | 123456 |

Without API keys, SMS is logged as `SIMULATED` and M-Pesa STK push confirms instantly (`MPESA_SIMULATE=true`). Turn simulation off in production.

## Going live checklist
1. Set a long `JWT_SECRET`, set `MPESA_SIMULATE=false` and put the API behind HTTPS (Nginx with Let's Encrypt).
2. Set `PUBLIC_URL` to the public HTTPS API address. Safaricom must be able to reach `/api/mpesa/...`.
3. For each school, open **Settings → M-Pesa** and enter the paybill, consumer key/secret and passkey. Then click **Register C2B URLs**.
4. Add your Africa's Talking API key and a registered sender ID.
5. Optional: add `ANTHROPIC_API_KEY` for Claude-written remarks and quiz generation.
6. Build the mobile app with `--dart-define=API_URL=https://…/api` (see `mobile/README.md`).

## Key API routes (all under `/api`)
- `auth/register-school`, `auth/login`, `auth/me`
- `students`, `staff`, `staff/assignments`, `academics/{classes,streams,subjects,topics,terms,grading}`
- `exams`, `exams/:id/{marksheet,marks,progress,publish,send-results}`, `cbc/assessments`
- `analytics/{dashboard,exam/:id,at-risk,student/:id/trend,student/:id/recommendations}`
- `reports/exam/:id/{student/:sid,bulk,merit-list}`, `reports/fees/{receipt/:id,statement/:sid,balances}` (PDF)
- `attendance`, `attendance/{summary,trend,devices,device/push}`
- `fees/{structures,invoices,payments,balances,summary,reminders,student/:id,mpesa/stk}`
- `mpesa/{stk-callback,c2b/validation,c2b/confirmation}` (Safaricom callbacks)
- `elearning/{lessons,quizzes,assignments,submissions}`, `ai/{comments/:examId,generate-quiz}`
- `imports/{students,marks/:examId,templates/:kind}`, `sync/{pull,push}`, `portal/{children,student/:id}`, `messages`, `platform/*`
