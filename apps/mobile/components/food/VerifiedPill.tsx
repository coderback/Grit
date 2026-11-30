import React from 'react';
import { View, Text } from 'react-native';
import { Colors } from '@/constants/colors';

/**
 * "✓ Verified": the numbers come from a government food table or the
 * manufacturer's own data, or two GRIT users read the same label.
 */
export function VerifiedPill({ size = 'small' }: { size?: 'small' | 'medium' }) {
  return (
    <View style={{ backgroundColor: `${Colors.teal}20`, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
      <Text style={{ color: Colors.teal, fontFamily: 'DMSans-Bold', fontSize: size === 'small' ? 10 : 11 }}>✓ Verified</Text>
    </View>
  );
}

/** "Unverified": a product a GRIT user added that nobody has checked yet. */
export function UnverifiedPill({ size = 'small' }: { size?: 'small' | 'medium' }) {
  return (
    <View style={{ backgroundColor: Colors.surface2, borderWidth: 1, borderColor: Colors.border, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
      <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Bold', fontSize: size === 'small' ? 10 : 11 }}>Unverified</Text>
    </View>
  );
}
