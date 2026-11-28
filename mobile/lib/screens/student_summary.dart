import 'dart:async';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../api.dart';
import '../widgets.dart';

class StudentSummary extends StatefulWidget {
  final String studentId;
  final bool embedded;
  const StudentSummary({super.key, required this.studentId, this.embedded = false});
  @override
  State<StudentSummary> createState() => _StudentSummaryState();
}

class _StudentSummaryState extends State<StudentSummary> {
  late Future<List<dynamic>> future = _load();
  Future<List<dynamic>> _load() => Future.wait([
        Api.instance.get('/portal/student/${widget.studentId}'),
        Api.instance.get('/fees/student/${widget.studentId}'),
      ]);
  void reload() => setState(() => future = _load());

  Future<void> openPdf(String path) async {
    final ok = await launchUrl(Api.instance.fileUrl(path), mode: LaunchMode.externalApplication);
    if (!ok && mounted) toast(context, 'Could not open the file', error: true);
  }

  @override
  Widget build(BuildContext context) {
    final body = FutureBuilder<List<dynamic>>(
      future: future,
      builder: (context, snap) {
        if (snap.connectionState != ConnectionState.done) return const Loading();
        if (snap.hasError) return ErrorView(snap.error.toString(), reload);
        final s = snap.data![0] as Map<String, dynamic>;
        final fees = snap.data![1] as Map<String, dynamic>;
        final student = s['student'] as Map<String, dynamic>;
        final latest = s['latest'] as Map<String, dynamic>?;
        final att = s['attendance'] as Map<String, dynamic>?;
        final trend = (s['trend'] as List).cast<Map<String, dynamic>>();
        final recs = s['recommendations'] as Map<String, dynamic>;
        final isParent = Api.instance.session!.role == 'PARENT';
        return RefreshIndicator(
          onRefresh: () async => reload(),
          child: ListView(padding: const EdgeInsets.all(16), children: [
            Text(student['name'] as String, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: navy)),
            Text('${student['admNo']} • ${student['className'] ?? ''} ${student['stream'] ?? ''}', style: const TextStyle(color: Colors.blueGrey)),
            const SizedBox(height: 14),
            GridView.count(
              crossAxisCount: 2, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), crossAxisSpacing: 10, mainAxisSpacing: 10, childAspectRatio: 1.7,
              children: [
                StatTile(label: 'Mean grade', value: latest?['meanGrade'] as String? ?? '—', hint: latest?['exam'] as String?, accent: true),
                StatTile(label: 'Position', value: latest == null ? '—' : '${latest['streamPosition']}/${latest['streamSize']}', hint: latest == null ? null : 'Overall ${latest['classPosition']}/${latest['classSize']}'),
                StatTile(label: 'Attendance', value: att?['rate'] == null ? '—' : '${att!['rate']}%', hint: att == null ? 'this term' : '${att['absent']} days absent'),
                StatTile(label: 'Fee balance', value: kes(fees['balance'] as num?)),
              ],
            ),
            const SizedBox(height: 14),
            if (trend.length > 1) ...[
              Section(title: 'Progress', child: TrendChart(values: trend.map((t) => (t['meanPoints'] as num).toDouble()).toList(), labels: trend.map((t) => t['exam'] as String).toList())),
              const SizedBox(height: 14),
            ],
            if (latest != null) ...[
              Section(
                title: latest['exam'] as String,
                action: TextButton.icon(onPressed: () => openPdf('/reports/exam/${latest['examId']}/student/${widget.studentId}'), icon: const Icon(Icons.picture_as_pdf, size: 18), label: const Text('Report')),
                child: Column(children: [
                  for (final x in (latest['subjects'] as List).cast<Map<String, dynamic>>())
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      child: Row(children: [
                        Expanded(child: Text(x['name'] as String)),
                        SizedBox(width: 44, child: Text(x['absent'] == true ? 'ABS' : '${x['score']}', textAlign: TextAlign.right)),
                        const SizedBox(width: 12),
                        SizedBox(width: 48, child: Align(alignment: Alignment.centerRight, child: GradeChip(x['grade'] as String))),
                      ]),
                    ),
                  if (latest['deviation'] != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Text('Change since last exam: ${(latest['deviation'] as num) >= 0 ? '+' : ''}${(latest['deviation'] as num).toStringAsFixed(2)} points',
                          style: TextStyle(fontWeight: FontWeight.w600, color: (latest['deviation'] as num) >= 0 ? Colors.green.shade700 : Colors.red.shade700)),
                    ),
                ]),
              ),
              const SizedBox(height: 14),
            ],
            if ((recs['weakTopics'] as List).isNotEmpty || (recs['lessons'] as List).isNotEmpty) ...[
              Section(
                title: 'Recommended revision',
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  for (final t in (recs['weakTopics'] as List)) Text('• ${t['name']} (${t['subject']}) — ${t['accuracy']}% in quizzes'),
                  for (final l in (recs['lessons'] as List)) Padding(padding: const EdgeInsets.only(top: 4), child: Text('📘 ${l['title']}')),
                  for (final q in (recs['quizzes'] as List)) Padding(padding: const EdgeInsets.only(top: 4), child: Text('📝 ${q['title']}')),
                ]),
              ),
              const SizedBox(height: 14),
            ],
            Section(
              title: 'Fees',
              action: isParent && ((fees['balance'] as num?) ?? 0) > 0
                  ? FilledButton.icon(
                      style: FilledButton.styleFrom(backgroundColor: gold, foregroundColor: navy, padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8)),
                      onPressed: () => showModalBottomSheet(context: context, isScrollControlled: true, builder: (_) => PaySheet(studentId: widget.studentId, balance: (fees['balance'] as num).toDouble(), onPaid: reload)),
                      icon: const Icon(Icons.phone_android, size: 18), label: const Text('Pay'))
                  : null,
              child: Column(children: [
                Row(mainAxisAlignment: MainAxisAlignment.spaceAround, children: [
                  _money('Billed', fees['billed'] as num?, navy),
                  _money('Paid', fees['paid'] as num?, Colors.green.shade700),
                  _money('Balance', fees['balance'] as num?, Colors.red.shade700),
                ]),
                if (fees['paybill'] != null)
                  Container(
                    margin: const EdgeInsets.only(top: 12), padding: const EdgeInsets.all(10), width: double.infinity,
                    decoration: BoxDecoration(color: const Color(0xFFEEF2F8), borderRadius: BorderRadius.circular(8)),
                    child: Text('Paybill ${fees['paybill']} • Account ${fees['account']}', style: const TextStyle(fontSize: 12)),
                  ),
                for (final p in (fees['payments'] as List).take(5).cast<Map<String, dynamic>>())
                  ListTile(
                    dense: true, contentPadding: EdgeInsets.zero,
                    title: Text('${kes(p['amount'] as num)} • ${p['method']}'),
                    subtitle: Text((p['createdAt'] as String).substring(0, 10)),
                    trailing: IconButton(icon: const Icon(Icons.receipt_long), onPressed: () => openPdf('/reports/fees/receipt/${p['id']}')),
                  ),
              ]),
            ),
          ]),
        );
      },
    );
    if (widget.embedded) return body;
    return Scaffold(appBar: AppBar(title: const Text('Learner')), body: body);
  }

  Widget _money(String label, num? v, Color c) => Column(children: [
        Text(label, style: const TextStyle(fontSize: 11, color: Colors.blueGrey)),
        Text(kes(v), style: TextStyle(fontWeight: FontWeight.w700, color: c)),
      ]);
}

/// M-Pesa STK push: sends a prompt to the parent's phone and polls for the result.
class PaySheet extends StatefulWidget {
  final String studentId;
  final double balance;
  final VoidCallback onPaid;
  const PaySheet({super.key, required this.studentId, required this.balance, required this.onPaid});
  @override
  State<PaySheet> createState() => _PaySheetState();
}

class _PaySheetState extends State<PaySheet> {
  final phone = TextEditingController(text: Api.instance.session?.user['phone'] == null ? '' : '0${(Api.instance.session!.user['phone'] as String).substring(3)}');
  late final amount = TextEditingController(text: widget.balance.round().toString());
  String? status;
  bool busy = false;

  Future<void> pay() async {
    setState(() { busy = true; status = 'Sending request…'; });
    try {
      final r = await Api.instance.post('/fees/mpesa/stk', {'studentId': widget.studentId, 'phone': phone.text, 'amount': num.parse(amount.text)}) as Map<String, dynamic>;
      if (r['simulated'] == true) return _done('Payment received (demo mode)');
      setState(() => status = 'Check your phone and enter your M-Pesa PIN…');
      for (var i = 0; i < 20; i++) {
        await Future.delayed(const Duration(seconds: 3));
        final st = await Api.instance.get('/fees/mpesa/stk/${r['checkoutRequestId']}') as Map<String, dynamic>;
        if (st['status'] == 'SUCCESS') return _done('Payment received. Thank you!');
        if (st['status'] == 'FAILED') { setState(() => status = st['resultDesc'] as String? ?? 'Payment failed'); return; }
      }
      setState(() => status = 'Still waiting. Your balance will update when M-Pesa confirms.');
    } catch (e) {
      setState(() => status = e.toString());
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void _done(String msg) {
    widget.onPaid();
    if (!mounted) return;
    Navigator.pop(context);
    toast(context, msg);
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(context).viewInsets.bottom + 20),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        const Text('Pay with M-Pesa', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: navy)),
        const SizedBox(height: 14),
        TextField(controller: phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'M-Pesa number')),
        const SizedBox(height: 10),
        TextField(controller: amount, keyboardType: TextInputType.number, decoration: InputDecoration(labelText: 'Amount (balance ${kes(widget.balance)})')),
        if (status != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(status!)),
        const SizedBox(height: 14),
        FilledButton(style: FilledButton.styleFrom(backgroundColor: gold, foregroundColor: navy), onPressed: busy ? null : pay, child: const Text('Send payment request')),
      ]),
    );
  }
}
