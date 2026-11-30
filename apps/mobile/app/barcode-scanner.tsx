import React, { useState, useCallback } from 'react';
import { View, Text, Pressable, StyleSheet, Alert } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFoodBarcode, type NormalizedFood } from '@/hooks/useFoodLog';
import { LogFoodSheet } from '@/components/food/LogFoodSheet';
import { AddProductSheet } from '@/components/food/AddProductSheet';
import { Colors } from '@/constants/colors';

export default function BarcodeScannerScreen() {
  const styles = makeStyles();
  // The day the Food tab is showing, so a scan logs to it
  const params = useLocalSearchParams<{ date?: string }>();
  const date = typeof params.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : undefined;
  const [permission, requestPermission] = useCameraPermissions();
  const [scannedCode, setScannedCode] = useState<string | null>(null);
  const [showSheet, setShowSheet] = useState(false);
  // "Add it" after a miss (Phase 8.1), and the product it gave to log
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<NormalizedFood | null>(null);

  const { data: food, isLoading, error } = useFoodBarcode(scannedCode);

  const handleBarcodeScan = useCallback(
    ({ data }: { data: string }) => {
      if (scannedCode) return; // debounce
      setScannedCode(data);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    },
    [scannedCode],
  );

  // When food data loads after a scan, open the log sheet
  React.useEffect(() => {
    if (food && scannedCode) {
      setShowSheet(true);
    }
  }, [food, scannedCode]);

  React.useEffect(() => {
    if (error && scannedCode) {
      Alert.alert(
        'Product not found',
        "GRIT doesn't have this barcode yet. Add it from the label so it's here next time (for everyone), or log it by hand.",
        [
          { text: 'Cancel', style: 'cancel', onPress: () => setScannedCode(null) },
          { text: 'Log by hand', onPress: () => setShowSheet(true) }, // opens sheet with empty food
          { text: 'Add it', onPress: () => setAdding(true) },
        ],
      );
    }
  }, [error, scannedCode]);

  if (!permission) return null;

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.permissionView}>
          <Text style={styles.permissionTitle}>Camera permission needed</Text>
          <Text style={styles.permissionBody}>
            GRIT uses the camera to scan food barcodes — free forever, never paywalled.
          </Text>
          <Pressable accessibilityRole="button" onPress={requestPermission} style={styles.permissionBtn}>
            <Text style={styles.permissionBtnText}>Allow camera access</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={{ marginTop: 12 }}>
            <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Regular' }}>
              Go back
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        onBarcodeScanned={scannedCode ? undefined : handleBarcodeScan}
        barcodeScannerSettings={{
          barcodeTypes: [
            'ean13', 'ean8', 'upc_a', 'upc_e',
            'code128', 'code39', 'qr',
          ],
        }}
      />

      {/* Overlay UI */}
      <SafeAreaView style={styles.overlay}>
        {/* Close button */}
        <Pressable accessibilityLabel="Close scanner" accessibilityRole="button"
          onPress={() => router.back()}
          style={styles.closeBtn}
        >
          <Text style={{ color: '#fff', fontSize: 28, lineHeight: 28 }}>×</Text>
        </Pressable>

        {/* Viewfinder box */}
        <View style={styles.viewfinderContainer}>
          <View style={styles.viewfinder}>
            {[
              styles.cornerTL, styles.cornerTR,
              styles.cornerBL, styles.cornerBR,
            ].map((corner, i) => (
              <View key={i} style={corner} />
            ))}
          </View>
          <Text style={styles.hint}>
            {scannedCode && isLoading
              ? 'Looking up product...'
              : 'Point at a barcode'}
          </Text>
        </View>

        {/* Rescan button */}
        {scannedCode && !showSheet && !adding && (
          <Pressable accessibilityRole="button"
            onPress={() => setScannedCode(null)}
            style={styles.rescanBtn}
          >
            <Text style={styles.rescanText}>Scan again</Text>
          </Pressable>
        )}
      </SafeAreaView>

      {adding && scannedCode && (
        <AddProductSheet
          barcode={scannedCode}
          onDone={(f) => {
            setAdded(f);
            setAdding(false);
            setShowSheet(true);
          }}
          onClose={() => setAdding(false)}
        />
      )}

      {showSheet && (
        <LogFoodSheet
          food={added ?? food ?? {
            offId: '',
            name: scannedCode ?? 'Unknown',
            brand: null,
            barcode: scannedCode,
            calories: 0,
            proteinG: 0,
            carbsG: 0,
            fatG: 0,
            servingQty: 1,
            servingUnit: 'serving',
            imageUrl: null,
          }}
          date={date}
          onClose={() => {
            setShowSheet(false);
            setAdded(null);
            setScannedCode(null);
            router.back();
          }}
        />
      )}
    </View>
  );
}

const CORNER_SIZE = 24;
const CORNER_THICKNESS = 3;

// Built during render, so it follows the current theme
const makeStyles = () => StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark },
  overlay: {
    flex: 1,
    paddingHorizontal: 24,
  },
  closeBtn: {
    alignSelf: 'flex-start',
    marginTop: 8,
    padding: 8,
  },
  viewfinderContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
  },
  viewfinder: {
    width: 260,
    height: 180,
    position: 'relative',
  },
  hint: {
    color: 'rgba(255,255,255,0.8)',
    fontFamily: 'DMSans-Regular',
    fontSize: 15,
  },
  cornerTL: {
    position: 'absolute', top: 0, left: 0,
    width: CORNER_SIZE, height: CORNER_SIZE,
    borderTopWidth: CORNER_THICKNESS, borderLeftWidth: CORNER_THICKNESS,
    borderColor: Colors.orange,
  },
  cornerTR: {
    position: 'absolute', top: 0, right: 0,
    width: CORNER_SIZE, height: CORNER_SIZE,
    borderTopWidth: CORNER_THICKNESS, borderRightWidth: CORNER_THICKNESS,
    borderColor: Colors.orange,
  },
  cornerBL: {
    position: 'absolute', bottom: 0, left: 0,
    width: CORNER_SIZE, height: CORNER_SIZE,
    borderBottomWidth: CORNER_THICKNESS, borderLeftWidth: CORNER_THICKNESS,
    borderColor: Colors.orange,
  },
  cornerBR: {
    position: 'absolute', bottom: 0, right: 0,
    width: CORNER_SIZE, height: CORNER_SIZE,
    borderBottomWidth: CORNER_THICKNESS, borderRightWidth: CORNER_THICKNESS,
    borderColor: Colors.orange,
  },
  permissionView: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 16,
  },
  permissionTitle: {
    color: Colors.text,
    fontFamily: 'DMSans-Bold',
    fontSize: 20,
    textAlign: 'center',
  },
  permissionBody: {
    color: Colors.muted,
    fontFamily: 'DMSans-Regular',
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  permissionBtn: {
    backgroundColor: Colors.orange,
    borderRadius: 999,
    paddingHorizontal: 24,
    paddingVertical: 14,
    marginTop: 8,
  },
  permissionBtnText: {
    color: '#fff',
    fontFamily: 'DMSans-Bold',
    fontSize: 16,
  },
  rescanBtn: {
    alignSelf: 'center',
    marginBottom: 32,
    paddingHorizontal: 24,
    paddingVertical: 12,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 999,
  },
  rescanText: {
    color: '#fff',
    fontFamily: 'DMSans-Medium',
    fontSize: 15,
  },
});
