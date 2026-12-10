import 'package:material_ui/material_ui.dart';

void main() {
  runApp(const PhilpzoDeliveryApp());
}

class PhilpzoPalette {
  static const Color burgundy = Color(0xFF55263A);
  static const Color antiqueGold = Color(0xFFD6A84B);
  static const Color warmIvory = Color(0xFFF3EBDD);
  static const Color charcoal = Color(0xFF34302D);
  static const Color white = Color(0xFFFFFFFF);
}

class PhilpzoDeliveryApp extends StatelessWidget {
  const PhilpzoDeliveryApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'PHILPZO Delivery',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        scaffoldBackgroundColor: PhilpzoPalette.warmIvory,
        colorScheme: const ColorScheme.light(
          primary: PhilpzoPalette.burgundy,
          secondary: PhilpzoPalette.antiqueGold,
          surface: PhilpzoPalette.white,
          onPrimary: PhilpzoPalette.white,
          onSurface: PhilpzoPalette.charcoal,
        ),
      ),
      home: const DeliveryShellHomeScreen(),
    );
  }
}

class DeliveryShellHomeScreen extends StatelessWidget {
  const DeliveryShellHomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        backgroundColor: PhilpzoPalette.burgundy,
        foregroundColor: PhilpzoPalette.white,
        title: const Text('PHILPZO Delivery Partner'),
        bottom: const PreferredSize(
          preferredSize: Size.fromHeight(3),
          child: ColoredBox(
            color: PhilpzoPalette.antiqueGold,
            child: SizedBox(height: 3, width: double.infinity),
          ),
        ),
      ),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: Card(
          color: PhilpzoPalette.white,
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
            side: const BorderSide(color: Color(0xFFE2D6C3)),
          ),
          child: const Padding(
            padding: EdgeInsets.all(20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'REALM: DELIVERY',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 1.1,
                    color: PhilpzoPalette.burgundy,
                  ),
                ),
                SizedBox(height: 8),
                Text(
                  'Delivery Partner Foundation (Phase 1 Shell)',
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w700,
                    color: PhilpzoPalette.charcoal,
                  ),
                ),
                SizedBox(height: 8),
                Text(
                  'Development build only. Duty shifts, assignments, and consented duty-only location tracking activate in Phase 11.',
                  style: TextStyle(
                    fontSize: 14,
                    color: Color(0xFF5D5651),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
