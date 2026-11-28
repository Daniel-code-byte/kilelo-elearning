import 'package:flutter/material.dart';
import '../api.dart';
import '../widgets.dart';
import 'login.dart';
import 'student_summary.dart';
import 'learn.dart';

/// Parents see their children; students go straight to their own summary + Learn tab.
class ParentHome extends StatefulWidget {
  const ParentHome({super.key});
  @override
  State<ParentHome> createState() => _ParentHomeState();
}

class _ParentHomeState extends State<ParentHome> {
  late Future<List<dynamic>> children = _load();
  int tab = 0;
  Future<List<dynamic>> _load() async => (await Api.instance.get('/portal/children')) as List<dynamic>;

  Future<void> logout() async {
    await Api.instance.logout();
    if (!mounted) return;
    Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const LoginScreen()));
  }

  @override
  Widget build(BuildContext context) {
    final s = Api.instance.session!;
    final student = s.role == 'STUDENT';
    return Scaffold(
      appBar: AppBar(
        title: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(s.name, style: const TextStyle(fontSize: 16)),
          Text(s.schoolName, style: const TextStyle(fontSize: 12, color: Color(0xFFAEBDD6))),
        ]),
        actions: [IconButton(onPressed: logout, icon: const Icon(Icons.logout))],
      ),
      body: tab == 1 && student
          ? const LearnScreen()
          : FutureBuilder<List<dynamic>>(
              future: children,
              builder: (context, snap) {
                if (snap.connectionState != ConnectionState.done) return const Loading();
                if (snap.hasError) return ErrorView(snap.error.toString(), () => setState(() => children = _load()));
                final list = snap.data!;
                if (list.isEmpty) return const Center(child: Text('No learners linked to this account.'));
                if (list.length == 1) return StudentSummary(studentId: list.first['id'] as String, embedded: true);
                return RefreshIndicator(
                  onRefresh: () async => setState(() => children = _load()),
                  child: ListView.separated(
                    padding: const EdgeInsets.all(16),
                    itemCount: list.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 10),
                    itemBuilder: (_, i) {
                      final c = list[i] as Map<String, dynamic>;
                      final bal = (c['feeBalance'] as num?) ?? 0;
                      return Card(
                        child: ListTile(
                          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                          title: Text(c['name'] as String, style: const TextStyle(fontWeight: FontWeight.w700, color: navy)),
                          subtitle: Text('${c['admNo']} • ${c['className'] ?? ''} ${c['stream'] ?? ''}'),
                          trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                            const Text('Balance', style: TextStyle(fontSize: 11, color: Colors.blueGrey)),
                            Text(kes(bal), style: TextStyle(fontWeight: FontWeight.w700, color: bal > 0 ? Colors.red.shade700 : Colors.green.shade700)),
                          ]),
                          onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => StudentSummary(studentId: c['id'] as String))),
                        ),
                      );
                    },
                  ),
                );
              },
            ),
      bottomNavigationBar: student
          ? NavigationBar(selectedIndex: tab, onDestinationSelected: (i) => setState(() => tab = i), destinations: const [
              NavigationDestination(icon: Icon(Icons.home_outlined), label: 'Home'),
              NavigationDestination(icon: Icon(Icons.menu_book_outlined), label: 'Learn'),
            ])
          : null,
    );
  }
}
