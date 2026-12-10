import 'package:flutter_test/flutter_test.dart';
import 'package:philpzo_delivery_mobile/main.dart';

void main() {
  testWidgets('renders PHILPZO Delivery shell honestly', (WidgetTester tester) async {
    await tester.pumpWidget(const PhilpzoDeliveryApp());

    expect(find.text('PHILPZO Delivery Partner'), findsOneWidget);
    expect(find.text('REALM: DELIVERY'), findsOneWidget);
    expect(find.text('Delivery Partner Foundation (Phase 1 Shell)'), findsOneWidget);
  });
}
