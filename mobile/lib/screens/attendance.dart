import 'package:flutter/material.dart';
import '../api.dart';
import '../offline.dart';
import '../widgets.dart';

class AttendanceScreen extends StatefulWidget {
  const AttendanceScreen({super.key});
  @override
  State<AttendanceScreen> createState() => _AttendanceScreenState();
}

class _AttendanceScreenState extends State<AttendanceScreen> {
  final store = OfflineStore.instance;
  String? streamId;
  final date = todayKE();
  final status = <String, String>{};
  static const options = ['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'];
  static const colors = {'PRESENT': Colors.green, 'LATE': Colors.orange, 'ABSENT': Colors.red, 'EXCUSED': Colors.blueGrey};

  List<Map<String, dynamic>> get students => store.list('students').where((s) => s['streamId'] == streamId && s['status'] == 'ACTIVE').toList()
    ..sort((a, b) => (a['admNo'] as String).compareTo(b['admNo'] as String));

  void pick(String? v) {
    setState(() {
      streamId = v;
      status.clear();
      for (final s in students) {
        final q = store.attendanceQueue.where((a) => a['studentId'] == s['id'] && a['date'] == date).firstOrNull;
        status[s['id'] as String] = (q?['status'] as String?) ?? 'PRESENT';
      }
    });
  }

  Future<void> save() async {
    status.forEach((id, st) => store.queueAttendance(studentId: id, date: date, status: st));
    await store.persist();
    if (!mounted) return;
    toast(context, 'Register saved on this phone. Syncing…');
    try { final r = await store.sync(); if (mounted) toast(context, r); } catch (_) { if (mounted) toast(context, 'Offline — will sync later'); }
    if (mounted) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    final classes = {for (final c in store.list('classes')) c['id']: c['name']};
    final absent = status.values.where((s) => s == 'ABSENT').length;
    return Scaffold(
      appBar: AppBar(title: Text('Attendance • $date')),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.all(12),
          child: DropdownButtonFormField<String>(
            value: streamId, isExpanded: true, decoration: const InputDecoration(labelText: 'Stream'),
            items: [for (final s in store.list('streams')) DropdownMenuItem(value: s['id'] as String, child: Text('${classes[s['classId']] ?? ''} ${s['name']}'))],
            onChanged: pick,
          ),
        ),
        if (streamId != null) Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: Text('${students.length} learners • $absent absent', style: const TextStyle(color: Colors.blueGrey))),
        Expanded(
          child: ListView.separated(
            itemCount: students.length,
            separatorBuilder: (_, __) => const Divider(height: 1),
            itemBuilder: (_, i) {
              final s = students[i];
              final id = s['id'] as String;
              return Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${s['admNo']}  ${s['firstName']} ${s['lastName']}', style: const TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 6),
                  Wrap(spacing: 6, children: [
                    for (final o in options)
                      ChoiceChip(
                        label: Text(o[0] + o.substring(1).toLowerCase(), style: TextStyle(color: status[id] == o ? Colors.white : null, fontSize: 12)),
                        selected: status[id] == o,
                        selectedColor: colors[o],
                        onSelected: (_) => setState(() => status[id] = o),
                      ),
                  ]),
                ]),
              );
            },
          ),
        ),
      ]),
      bottomNavigationBar: streamId == null ? null : SafeArea(child: Padding(padding: const EdgeInsets.all(12), child: FilledButton.icon(onPressed: save, icon: const Icon(Icons.check), label: const Text('Save register')))),
    );
  }
}
