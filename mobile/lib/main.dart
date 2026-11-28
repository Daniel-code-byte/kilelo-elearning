import 'package:flutter/material.dart';
import 'api.dart';
import 'offline.dart';
import 'widgets.dart';
import 'screens/login.dart';
import 'screens/parent_home.dart';
import 'screens/teacher_home.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final session = await Api.instance.restore();
  await OfflineStore.instance.load();
  runApp(KileloApp(signedIn: session != null));
}

class KileloApp extends StatelessWidget {
  final bool signedIn;
  const KileloApp({super.key, required this.signedIn});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Kilelo',
      debugShowCheckedModeBanner: false,
      theme: kileloTheme(),
      home: signedIn ? homeFor(Api.instance.session!) : const LoginScreen(),
    );
  }
}

/// Teachers & admins get the offline marks/attendance app; parents & students the portal.
Widget homeFor(Session s) => s.isStaff ? const TeacherHome() : const ParentHome();
