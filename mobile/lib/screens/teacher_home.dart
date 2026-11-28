import 'package:flutter/material.dart';
import '../api.dart';
import '../offline.dart';
import '../widgets.dart';
import 'login.dart';
import 'mark_entry.dart';
import 'attendance.dart';

/// Teacher app — works fully offline after the first sync.
class TeacherHome extends StatefulWidget {
  const TeacherHome({super.key});
  @override
  State<TeacherHome> createState() => _TeacherHomeState();
}

class _TeacherHomeState extends State<TeacherHome> with WidgetsBindingObserver {
  final store = OfflineStore.instance;
  bool syncing = false;
  String? message;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    sync(silent: true);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  // try again whenever the app comes back to the foreground
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) sync(silent: true);
  }

  Future<void> sync({bool silent = false}) async {
    if (syncing) return;
    setState(() => syncing = true);
    try {
      final r = await store.sync();
      if (mounted) setState(() => message = r);
    } catch (e) {
      if (mounted) setState(() => message = 'Offline — ${store.pending} item(s) saved on this phone');
      if (!silent && mounted) toast(context, 'Could not reach the server. Your work is saved and will sync later.', error: true);
    } finally {
      if (mounted) setState(() => syncing = false);
    }
  }

  Future<void> logout() async {
    if (store.pending > 0) {
      final ok = await showDialog<bool>(context: context, builder: (c) => AlertDialog(
        title: const Text('Unsynced work'),
        content: Text('${store.pending} marks/attendance entries have not been sent. Logging out will delete them.'),
        actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Log out anyway'))],
      ));
      if (ok != true) return;
    }
    await store.clear();
    await Api.instance.logout();
    if (!mounted) return;
    Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const LoginScreen()));
  }

  @override
  Widget build(BuildContext context) {
    final s = Api.instance.session!;
    final ready = store.data.isNotEmpty;
    return Scaffold(
      appBar: AppBar(
        title: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(s.name, style: const TextStyle(fontSize: 16)),
          Text(s.schoolName, style: const TextStyle(fontSize: 12, color: Color(0xFFAEBDD6))),
        ]),
        actions: [IconButton(onPressed: logout, icon: const Icon(Icons.logout))],
      ),
      body: RefreshIndicator(
        onRefresh: () => sync(),
        child: ListView(padding: const EdgeInsets.all(16), children: [
          Card(
            child: ListTile(
              leading: Icon(store.pending > 0 ? Icons.cloud_upload_outlined : Icons.cloud_done_outlined, color: store.pending > 0 ? gold : Colors.green),
              title: Text(store.pending > 0 ? '${store.pending} item(s) waiting to sync' : 'Everything is synced'),
              subtitle: Text(message ?? (store.lastSync == null ? 'Not synced yet' : 'Last sync ${store.lastSync!.substring(0, 16).replaceFirst('T', ' ')} UTC')),
              trailing: syncing ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2)) : IconButton(icon: const Icon(Icons.sync), onPressed: () => sync()),
            ),
          ),
          const SizedBox(height: 16),
          if (!ready)
            const Padding(padding: EdgeInsets.all(24), child: Text('Connect to the internet once to download your classes. After that you can work offline.', textAlign: TextAlign.center))
          else ...[
            _action(Icons.edit_note, 'Enter exam marks', 'Works offline — syncs automatically', () => _open(const MarkEntryScreen())),
            const SizedBox(height: 12),
            _action(Icons.fact_check_outlined, 'Take attendance', 'Daily register for a stream', () => _open(const AttendanceScreen())),
            const SizedBox(height: 20),
            Text('Term: ${store.data['term'] == null ? '—' : 'Term ${store.data['term']['number']}, ${store.data['term']['year']}'}', style: const TextStyle(color: Colors.blueGrey)),
            Text('${store.list('students').where((x) => x['status'] == 'ACTIVE').length} students • ${store.list('exams').length} exams this term', style: const TextStyle(color: Colors.blueGrey)),
          ],
        ]),
      ),
    );
  }

  Future<void> _open(Widget w) async {
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => w));
    if (mounted) { setState(() {}); sync(silent: true); }
  }

  Widget _action(IconData icon, String title, String sub, VoidCallback onTap) => Card(
        child: ListTile(
          contentPadding: const EdgeInsets.all(14),
          leading: CircleAvatar(backgroundColor: navy, child: Icon(icon, color: gold)),
          title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700, color: navy)),
          subtitle: Text(sub),
          trailing: const Icon(Icons.chevron_right),
          onTap: onTap,
        ),
      );
}
