import 'package:flutter/material.dart';
import '../api.dart';
import '../offline.dart';
import '../widgets.dart';

class MarkEntryScreen extends StatefulWidget {
  const MarkEntryScreen({super.key});
  @override
  State<MarkEntryScreen> createState() => _MarkEntryScreenState();
}

class _MarkEntryScreenState extends State<MarkEntryScreen> {
  final store = OfflineStore.instance;
  String? examId, streamId, subjectId;
  final controllers = <String, TextEditingController>{};

  bool get isTeacher => Api.instance.session!.role == 'TEACHER';
  List<Map<String, dynamic>> get assignments => store.list('assignments');

  Map<String, dynamic>? get exam => store.list('exams').where((e) => e['id'] == examId).firstOrNull;
  Map<String, dynamic>? get klass => exam == null ? null : store.list('classes').where((c) => c['id'] == exam!['classId']).firstOrNull;

  List<Map<String, dynamic>> get streams {
    if (exam == null) return [];
    return store.list('streams').where((s) => s['classId'] == exam!['classId'] && (!isTeacher || assignments.any((a) => a['streamId'] == s['id']))).toList();
  }

  List<Map<String, dynamic>> get subjects {
    if (klass == null) return [];
    return store.list('subjects').where((s) => s['curriculum'] == klass!['curriculum'] &&
        (!isTeacher || assignments.any((a) => a['subjectId'] == s['id'] && (streamId == null || a['streamId'] == streamId)))).toList();
  }

  List<Map<String, dynamic>> get students => store.list('students')
      .where((s) => s['streamId'] == streamId && s['status'] == 'ACTIVE').toList()
    ..sort((a, b) => (a['admNo'] as String).compareTo(b['admNo'] as String));

  void _prefill() {
    controllers.clear();
    for (final st in students) {
      final queued = store.marksQueue.where((m) => m['examId'] == examId && m['subjectId'] == subjectId && m['studentId'] == st['id']).firstOrNull;
      controllers[st['id'] as String] = TextEditingController(text: queued == null ? '' : (queued['absent'] == true ? 'X' : '${queued['score']}'));
    }
  }

  Future<void> save() async {
    final outOf = (exam!['outOf'] as num).toDouble();
    var n = 0;
    for (final e in controllers.entries) {
      final t = e.value.text.trim().toUpperCase();
      if (t.isEmpty) continue;
      if (t == 'X' || t == 'ABS') {
        store.queueMark(examId: examId!, subjectId: subjectId!, studentId: e.key, absent: true);
      } else {
        final v = double.tryParse(t);
        if (v == null || v < 0 || v > outOf) { toast(context, 'Invalid score "$t" — use 0–${outOf.round()} or X', error: true); return; }
        store.queueMark(examId: examId!, subjectId: subjectId!, studentId: e.key, score: v);
      }
      n++;
    }
    await store.persist();
    if (!mounted) return;
    toast(context, '$n marks saved on this phone. Syncing…');
    try { final r = await store.sync(); if (mounted) toast(context, r); } catch (_) { if (mounted) toast(context, 'Offline — will sync later'); }
  }

  @override
  Widget build(BuildContext context) {
    final exams = store.list('exams').where((e) => e['published'] != true).toList();
    String className(String classId) => (store.list('classes').where((c) => c['id'] == classId).firstOrNull?['name'] as String?) ?? '';
    return Scaffold(
      appBar: AppBar(title: const Text('Enter marks')),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.all(12),
          child: Column(children: [
            DropdownButtonFormField<String>(
              value: examId, isExpanded: true, decoration: const InputDecoration(labelText: 'Exam'),
              items: [for (final e in exams) DropdownMenuItem(value: e['id'] as String, child: Text('${className(e['classId'] as String)} — ${e['name']}'))],
              onChanged: (v) => setState(() { examId = v; streamId = null; subjectId = null; controllers.clear(); }),
            ),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(child: DropdownButtonFormField<String>(
                value: streamId, isExpanded: true, decoration: const InputDecoration(labelText: 'Stream'),
                items: [for (final s in streams) DropdownMenuItem(value: s['id'] as String, child: Text(s['name'] as String))],
                onChanged: (v) => setState(() { streamId = v; subjectId = null; controllers.clear(); }),
              )),
              const SizedBox(width: 8),
              Expanded(child: DropdownButtonFormField<String>(
                value: subjectId, isExpanded: true, decoration: const InputDecoration(labelText: 'Subject'),
                items: [for (final s in subjects) DropdownMenuItem(value: s['id'] as String, child: Text(s['code'] as String))],
                onChanged: (v) => setState(() { subjectId = v; _prefill(); }),
              )),
            ]),
          ]),
        ),
        Expanded(
          child: subjectId == null || streamId == null
              ? const Center(child: Text('Choose exam, stream and subject.\nType X for absent.', textAlign: TextAlign.center))
              : ListView.separated(
                  itemCount: students.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (_, i) {
                    final st = students[i];
                    return ListTile(
                      title: Text('${st['firstName']} ${st['lastName']}'),
                      subtitle: Text(st['admNo'] as String),
                      trailing: SizedBox(
                        width: 80,
                        child: TextField(
                          controller: controllers[st['id']],
                          textAlign: TextAlign.center,
                          keyboardType: const TextInputType.numberWithOptions(decimal: true),
                          textInputAction: i == students.length - 1 ? TextInputAction.done : TextInputAction.next,
                          decoration: InputDecoration(hintText: '/${exam?['outOf']}', isDense: true),
                        ),
                      ),
                    );
                  },
                ),
        ),
      ]),
      bottomNavigationBar: subjectId == null
          ? null
          : SafeArea(child: Padding(padding: const EdgeInsets.all(12), child: FilledButton.icon(onPressed: save, icon: const Icon(Icons.save), label: const Text('Save marks')))),
    );
  }
}
