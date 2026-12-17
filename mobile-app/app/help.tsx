import React from 'react';
import { ScrollView, View } from 'react-native';
import { TopBar } from '../components/AppHeader';
import { T } from '../components/ui/primitives';
import { GUTTER } from '../lib/layout';

const SECTIONS = [
  {
    title: 'Shipping',
    body: 'Ready-to-wear orders ship within 1–2 working days and arrive in 3–7 days depending on your PIN code. Shipping is free on orders over ₹1,999; below that it is ₹99. Made-to-measure pieces are cut after you order and ship in 7–14 days.',
  },
  {
    title: 'Cancellations',
    body: 'You can cancel from the order page until the order ships. Paid orders are refunded to the original payment method.',
  },
  {
    title: 'Returns',
    body: 'Request a return from the order page within 15 days of delivery. Items must be unworn with tags attached. Made-to-measure and customised pieces cannot be returned unless they arrive damaged or differ from your saved measurements.',
  },
  {
    title: 'Refunds',
    body: 'Online payments are refunded to the original method once the return is received; banks usually show it within 5–7 working days. Cash-on-delivery refunds are paid by bank transfer or UPI.',
  },
];

export default function HelpScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <TopBar title="Shipping & returns" />
      <ScrollView contentContainerStyle={{ padding: GUTTER, gap: 22, paddingBottom: 48, maxWidth: 680, width: '100%', alignSelf: 'center' }}>
        {SECTIONS.map(s => (
          <View key={s.title} style={{ gap: 6 }}>
            <T variant="heading">{s.title}</T>
            <T>{s.body}</T>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
