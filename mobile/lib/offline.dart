import 'dart:convert';
import 'dart:math';
import 'package:shared_preferences/shared_preferences.dart';
import 'api.dart';

/// Offline-first store for teachers: cached reference data + a queue of marks/attendance.
/// Everything entered offline is pushed to /sync/push when the network returns (last write wins).
class OfflineStore {
  OfflineStore._();
  static final OfflineStore instance = OfflineStore._();

  Map<String, dynamic> data = {};
  List<Map<String, dynamic>> marksQueue = [];
  List<Map<String, dynamic>> attendanceQueue = [];
  String? lastSync;

  int get pending => marksQueue.length + attendanceQueue.length;

  Future<void> load() async {
    final p = await SharedPreferences.getInstance();
    data = jsonDecode(p.getString('offline.data') ?? '{}') as Map<String, dynamic>;
    marksQueue = (jsonDecode(p.getString('offline.marks') ?? '[]') as List).cast<Map<String, dynamic>>();
    attendanceQueue = (jsonDecode(p.getString('offline.attendance') ?? '[]') as List).cast<Map<String, dynamic>>();
    lastSync = p.getString('offline.lastSync');
  }

  Future<void> _save() async {
    final p = await SharedPreferences.getInstance();
    await p.setString('offline.data', jsonEncode(data));
    await p.setString('offline.marks', jsonEncode(marksQueue));
    await p.setString('offline.attendance', jsonEncode(attendanceQueue));
    if (lastSync != null) await p.setString('offline.lastSync', lastSync!);
  }

  String _id() {
    final r = Random();
    return '${DateTime.now().microsecondsSinceEpoch}-${r.nextInt(1 << 30)}';
  }

  List<Map<String, dynamic>> list(String key) => ((data[key] as List?) ?? []).cast<Map<String, dynamic>>();

  void queueMark({required String examId, required String subjectId, required String studentId, double? score, bool absent = false}) {
    marksQueue.removeWhere((m) => m['examId'] == examId && m['subjectId'] == subjectId && m['studentId'] == studentId);
    marksQueue.add({
      'clientId': _id(), 'examId': examId, 'subjectId': subjectId, 'studentId': studentId,
      'score': score, 'absent': absent, 'updatedAt': DateTime.now().toUtc().toIso8601String(),
    });
  }

  void queueAttendance({required String studentId, required String date, required String status}) {
    attendanceQueue.removeWhere((a) => a['studentId'] == studentId && a['date'] == date);
    attendanceQueue.add({'clientId': _id(), 'studentId': studentId, 'date': date, 'status': status, 'updatedAt': DateTime.now().toUtc().toIso8601String()});
  }

  Future<void> persist() => _save();

  /// Push queued work, then pull fresh reference data. Returns a short status line.
  Future<String> sync() async {
    var pushed = 0;
    var failed = 0;
    if (pending > 0) {
      final res = await Api.instance.post('/sync/push', {'marks': marksQueue, 'attendance': attendanceQueue}) as Map<String, dynamic>;
      final done = <String>{...(res['applied'] as List).cast<String>(), ...(res['skipped'] as List).cast<String>()};
      final errors = (res['errors'] as List).cast<Map<String, dynamic>>();
      pushed = done.length;
      failed = errors.length;
      // drop everything the server answered for (errors won't succeed on retry either)
      final answered = {...done, ...errors.map((e) => e['clientId'] as String)};
      marksQueue.removeWhere((m) => answered.contains(m['clientId']));
      attendanceQueue.removeWhere((a) => answered.contains(a['clientId']));
    }
    final pulled = await Api.instance.get('/sync/pull${lastSync == null ? '' : '?since=${Uri.encodeComponent(lastSync!)}'}') as Map<String, dynamic>;
    // students are incremental; everything else is replaced
    final students = {for (final s in list('students')) s['id'] as String: s};
    for (final s in (pulled['students'] as List).cast<Map<String, dynamic>>()) {
      students[s['id'] as String] = s;
    }
    data = {...pulled, 'students': students.values.toList()};
    lastSync = pulled['serverTime'] as String;
    await _save();
    return 'Synced: $pushed sent${failed > 0 ? ', $failed rejected' : ''}';
  }

  Future<void> clear() async {
    data = {};
    marksQueue = [];
    attendanceQueue = [];
    lastSync = null;
    await _save();
  }
}
