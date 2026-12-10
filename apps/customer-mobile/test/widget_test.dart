import 'package:flutter_test/flutter_test.dart';
import 'package:philpzo_customer_mobile/main.dart';

void main() {
  testWidgets('renders PHILPZO Customer shell honestly', (WidgetTester tester) async {
    await tester.pumpWidget(const PhilpzoCustomerApp());

    expect(find.text('PHILPZO Commerce'), findsOneWidget);
    expect(find.text('THINK BEYOND. CREATE BEYOND.'), findsOneWidget);
    expect(find.text('Customer Mobile Foundation (Phase 1 Shell)'), findsOneWidget);
  });
}
