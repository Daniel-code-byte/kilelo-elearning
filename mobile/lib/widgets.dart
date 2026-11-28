import 'package:flutter/material.dart';

const navy = Color(0xFF0B1F3A);
const navy2 = Color(0xFF142C4E);
const gold = Color(0xFFC8961E);
const bg = Color(0xFFF6F8FB);

ThemeData kileloTheme() => ThemeData(
      useMaterial3: true,
      colorScheme: ColorScheme.fromSeed(seedColor: navy, primary: navy, secondary: gold, surface: Colors.white),
      scaffoldBackgroundColor: bg,
      appBarTheme: const AppBarTheme(backgroundColor: navy, foregroundColor: Colors.white, elevation: 0),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Colors.white,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(backgroundColor: navy, padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10))),
      ),
      cardTheme: CardThemeData(color: Colors.white, elevation: 0, margin: EdgeInsets.zero, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: const BorderSide(color: Color(0xFFEEF2F8)))),
    );

class StatTile extends StatelessWidget {
  final String label;
  final String value;
  final String? hint;
  final bool accent;
  const StatTile({super.key, required this.label, required this.value, this.hint, this.accent = false});
  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: accent ? navy : Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: accent ? navy : const Color(0xFFEEF2F8))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label.toUpperCase(), style: TextStyle(fontSize: 10, letterSpacing: .6, color: accent ? const Color(0xFFAEBDD6) : Colors.blueGrey)),
        const SizedBox(height: 6),
        Text(value, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: accent ? gold : navy)),
        if (hint != null) Text(hint!, style: TextStyle(fontSize: 11, color: accent ? const Color(0xFFAEBDD6) : Colors.blueGrey), maxLines: 1, overflow: TextOverflow.ellipsis),
      ]),
    );
  }
}

class Section extends StatelessWidget {
  final String title;
  final Widget child;
  final Widget? action;
  const Section({super.key, required this.title, required this.child, this.action});
  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [Expanded(child: Text(title, style: const TextStyle(fontWeight: FontWeight.w700, color: navy, fontSize: 15))), if (action != null) action!]),
          const SizedBox(height: 10),
          child,
        ]),
      ),
    );
  }
}

Color gradeColor(String g) {
  if (g.startsWith('A') || g.startsWith('EE')) return const Color(0xFF059669);
  if (g.startsWith('B') || g.startsWith('ME')) return navy2;
  if (g.startsWith('C') || g.startsWith('AE')) return const Color(0xFFB45309);
  return const Color(0xFFDC2626);
}

class GradeChip extends StatelessWidget {
  final String grade;
  const GradeChip(this.grade, {super.key});
  @override
  Widget build(BuildContext context) {
    final c = gradeColor(grade);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(color: c.withValues(alpha: .1), borderRadius: BorderRadius.circular(20)),
      child: Text(grade, style: TextStyle(color: c, fontWeight: FontWeight.w700, fontSize: 12)),
    );
  }
}

/// Simple line chart of mean points across exams.
class TrendChart extends StatelessWidget {
  final List<double> values;
  final List<String> labels;
  final double max;
  const TrendChart({super.key, required this.values, required this.labels, this.max = 12});
  @override
  Widget build(BuildContext context) => SizedBox(height: 150, width: double.infinity, child: CustomPaint(painter: _TrendPainter(values, labels, max)));
}

class _TrendPainter extends CustomPainter {
  final List<double> v;
  final List<String> l;
  final double max;
  _TrendPainter(this.v, this.l, this.max);
  @override
  void paint(Canvas canvas, Size size) {
    if (v.isEmpty) return;
    const pad = 22.0;
    final w = size.width - pad * 2;
    final h = size.height - 36;
    final grid = Paint()..color = const Color(0xFFEEF2F8);
    for (var i = 0; i <= 4; i++) {
      final y = 8 + h * i / 4;
      canvas.drawLine(Offset(pad, y), Offset(size.width - pad, y), grid);
    }
    Offset pt(int i) => Offset(pad + (v.length == 1 ? w / 2 : w * i / (v.length - 1)), 8 + h - (v[i] / max).clamp(0, 1) * h);
    final path = Path()..moveTo(pt(0).dx, pt(0).dy);
    for (var i = 1; i < v.length; i++) {
      path.lineTo(pt(i).dx, pt(i).dy);
    }
    canvas.drawPath(path, Paint()..color = gold..strokeWidth = 3..style = PaintingStyle.stroke);
    for (var i = 0; i < v.length; i++) {
      canvas.drawCircle(pt(i), 4, Paint()..color = navy);
      _text(canvas, v[i].toStringAsFixed(1), pt(i) + const Offset(0, -16), 10, navy);
      _text(canvas, l[i].length > 10 ? '${l[i].substring(0, 10)}…' : l[i], Offset(pt(i).dx, size.height - 12), 9, Colors.blueGrey);
    }
  }

  void _text(Canvas c, String s, Offset center, double size, Color color) {
    final tp = TextPainter(text: TextSpan(text: s, style: TextStyle(fontSize: size, color: color)), textDirection: TextDirection.ltr)..layout();
    tp.paint(c, center - Offset(tp.width / 2, tp.height / 2));
  }

  @override
  bool shouldRepaint(covariant _TrendPainter old) => old.v != v;
}

void toast(BuildContext context, String msg, {bool error = false}) {
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg), backgroundColor: error ? Colors.red.shade700 : navy));
}

class Loading extends StatelessWidget {
  const Loading({super.key});
  @override
  Widget build(BuildContext context) => const Center(child: Padding(padding: EdgeInsets.all(32), child: CircularProgressIndicator()));
}

class ErrorView extends StatelessWidget {
  final String message;
  final VoidCallback onRetry;
  const ErrorView(this.message, this.onRetry, {super.key});
  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Icon(Icons.wifi_off, size: 40, color: Colors.blueGrey),
            const SizedBox(height: 8),
            Text(message, textAlign: TextAlign.center),
            const SizedBox(height: 12),
            OutlinedButton(onPressed: onRetry, child: const Text('Try again')),
          ]),
        ),
      );
}
