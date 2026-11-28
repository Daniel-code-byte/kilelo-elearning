import 'package:flutter/material.dart';
import '../api.dart';
import '../main.dart';
import '../widgets.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  int mode = 1; // 0 staff, 1 parent, 2 student
  final id = TextEditingController();
  final pw = TextEditingController();
  final code = TextEditingController();
  bool busy = false;
  String? error;

  Future<void> submit() async {
    setState(() { busy = true; error = null; });
    try {
      final s = await Api.instance.login(id.text, pw.text, schoolCode: mode == 0 ? null : code.text);
      if (!mounted) return;
      Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => homeFor(s)));
    } catch (e) {
      setState(() => error = e.toString());
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final labels = ['Email or phone', 'Phone number', 'Admission number'];
    return Scaffold(
      backgroundColor: navy,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Column(children: [
              Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                Container(width: 40, height: 40, decoration: BoxDecoration(color: gold, borderRadius: BorderRadius.circular(10)), child: const Icon(Icons.landscape, color: navy)),
                const SizedBox(width: 10),
                const Text('Kilelo', style: TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.w800)),
              ]),
              const SizedBox(height: 6),
              const Text('Results • Fees • Learning', style: TextStyle(color: Color(0xFFAEBDD6))),
              const SizedBox(height: 28),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(20),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    SegmentedButton<int>(
                      segments: const [ButtonSegment(value: 0, label: Text('Staff')), ButtonSegment(value: 1, label: Text('Parent')), ButtonSegment(value: 2, label: Text('Student'))],
                      selected: {mode},
                      onSelectionChanged: (v) => setState(() { mode = v.first; error = null; }),
                    ),
                    const SizedBox(height: 16),
                    TextField(controller: id, decoration: InputDecoration(labelText: labels[mode]), keyboardType: mode == 1 ? TextInputType.phone : TextInputType.text),
                    if (mode != 0) ...[const SizedBox(height: 12), TextField(controller: code, decoration: const InputDecoration(labelText: 'School code'))],
                    const SizedBox(height: 12),
                    TextField(controller: pw, obscureText: true, decoration: InputDecoration(labelText: mode == 0 ? 'Password' : 'PIN'), onSubmitted: (_) => submit()),
                    if (error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(error!, style: const TextStyle(color: Colors.red))),
                    const SizedBox(height: 16),
                    FilledButton(onPressed: busy ? null : submit, child: busy ? const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Text('Log in')),
                  ]),
                ),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}
