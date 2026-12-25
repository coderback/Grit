import React, { useRef, useState } from 'react';
import { View, Text, Pressable, Image, Platform, Switch } from 'react-native';
import BottomSheet, { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import * as Haptics from 'expo-haptics';
import { SheetTextInput, sheetKeyboardProps } from '@/components/ui/SheetTextInput';
import { Button } from '@/components/ui/Button';
import { useContribute, useReadLabel } from '@/hooks/useContribute';
import { useEnsureAiConsent } from '@/hooks/useAiConsent';
import { useMe } from '@/hooks/useMe';
import type { NormalizedFood } from '@/hooks/useFoodLog';
import { useHideTabBar } from '@/stores/uiStore';
import { showToast } from '@/stores/toastStore';
import { notify } from '@/lib/confirm';
import { pickPhoto, type PickedPhoto } from '@/lib/photo';
import { deviceLocale } from '@/lib/searchEvents';
import {
  LABEL_FIELDS,
  checkForm,
  contributePayload,
  emptyForm,
  formFromDraft,
  labelFood,
  outcomeMessage,
  type LabelForm,
  type LabelKey,
} from '@/lib/foodTrust';
import { Colors } from '@/constants/colors';

/** Read during render, so it follows the current theme */
const fieldStyle = () => ({
  backgroundColor: Colors.surface2,
  borderRadius: 14,
  padding: 12,
  color: Colors.text,
  fontFamily: 'DMSans-Regular',
  fontSize: 15,
  borderWidth: 1.5,
  borderColor: Colors.border,
} as const);

const errorText = (err: any, fallback: string) => err?.response?.data?.message?.toString() ?? fallback;

interface AddProductSheetProps {
  barcode: string;
  /**
   * add: after a barcode miss. check: reading the label of a product
   * another user added, to verify it.
   */
  mode?: 'add' | 'check';
  /** The product as GRIT has it, ready to log */
  onDone: (food: NormalizedFood) => void;
  onClose: () => void;
}

/**
 * Add a product GRIT doesn't have (Phase 8.1): photograph the nutrition
 * panel and the ingredients, check what was read, and send it. A product
 * that passes the checks is added for everyone, unverified until a second
 * user's reading agrees.
 */
export function AddProductSheet({ barcode, mode = 'add', onDone, onClose }: AddProductSheetProps) {
  const sheetRef = useRef<BottomSheet>(null);
  useHideTabBar();
  const ensureAiConsent = useEnsureAiConsent();
  const { mutateAsync: readLabel, isPending: reading } = useReadLabel();
  const { mutateAsync: contribute, isPending: sending } = useContribute();

  const [panel, setPanel] = useState<PickedPhoto | null>(null);
  const [ingredients, setIngredients] = useState<PickedPhoto | null>(null);
  // Null until the label is read, or the user chooses to type it in
  const [form, setForm] = useState<LabelForm | null>(null);
  const [problems, setProblems] = useState<{ code: string; message: string }[]>([]);
  const [scaled, setScaled] = useState(false);
  const [failed, setFailed] = useState(false);
  // Starts from Settings → Privacy → "Share products I add with Open Food Facts"
  const { data: me } = useMe();
  const [shareOff, setShareOff] = useState(!!me?.consentOffSharing);

  async function read() {
    if (!panel) return;
    if (!(await ensureAiConsent())) return;
    try {
      const draft = await readLabel({
        panelBase64: panel.base64,
        ingredientsBase64: ingredients?.base64,
        imageType: 'image/jpeg',
      });
      setForm(formFromDraft(draft, form ?? emptyForm()));
      setProblems(draft.problems);
      setScaled(draft.scaledFromServing);
    } catch (err: any) {
      notify("Couldn't read the label", errorText(err, 'Check your connection and try again, or type the numbers in.'));
    }
  }

  async function send() {
    if (!form) return;
    const checked = checkForm(form);
    if (!checked.ok) {
      notify('A few details missing', checked.message);
      return;
    }
    try {
      const res = await contribute(
        contributePayload(barcode, form, checked.values, { shareOff, country: deviceLocale().country }),
      );
      if (res.outcome === 'failed') {
        setProblems(res.problems);
        setFailed(true);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(outcomeMessage(res), 'info');
      // A differing reading: log what the user's own label says
      onDone(res.outcome === 'differs' || !res.food ? labelFood(barcode, form, checked.values) : res.food);
    } catch (err: any) {
      notify("Couldn't send it", errorText(err, 'Check your connection and try again.'));
    }
  }

  /** Log it with the typed numbers, without adding it for everyone. */
  function logJustForMe() {
    if (!form) return;
    const checked = checkForm(form);
    if (!checked.ok) {
      notify('A few details missing', checked.message);
      return;
    }
    onDone(labelFood(barcode, form, checked.values));
  }

  const set = (patch: Partial<LabelForm>) => setForm((f) => (f ? { ...f, ...patch } : f));
  const setValue = (key: LabelKey, value: string) =>
    setForm((f) => (f ? { ...f, values: { ...f.values, [key]: value.replace(/[^0-9.,]/g, '') } } : f));

  const chip = (label: string, onPress: () => void, a11y: string) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={{ flex: 1, paddingVertical: 12, borderRadius: 14, backgroundColor: Colors.surface2, borderWidth: 1.5, borderColor: Colors.border, alignItems: 'center' }}
    >
      <Text style={{ color: Colors.text, fontFamily: 'DMSans-Medium', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );

  const photoRow = (
    title: string,
    photo: PickedPhoto | null,
    setPhoto: (p: PickedPhoto | null) => void,
    what: string,
  ) => (
    <View style={{ gap: 8 }}>
      <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Medium', fontSize: 12 }}>{title}</Text>
      {photo ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Image source={{ uri: photo.uri }} style={{ width: 72, height: 72, borderRadius: 12 }} accessibilityLabel={`Photo of the ${what}`} />
          <Pressable onPress={() => setPhoto(null)} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: Colors.error, fontFamily: 'DMSans-Medium', fontSize: 14 }}>Remove photo</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {Platform.OS !== 'web' &&
            chip('📷 Take photo', async () => setPhoto(await pickPhoto(true)), `Take a photo of the ${what}`)}
          {chip('🖼️ Choose photo', async () => setPhoto(await pickPhoto(false)), `Choose a photo of the ${what}`)}
        </View>
      )}
    </View>
  );

  const title = mode === 'check' ? 'Check the label' : 'Add this product';
  const intro = form
    ? 'Check these against the label, per 100 g. Fix anything that was misread.'
    : mode === 'check'
      ? "Another GRIT user added this product. Photograph your pack's nutrition label: if it matches, the product is verified for everyone."
      : "GRIT doesn't have this barcode yet. Photograph the nutrition label and it'll be read for you to check.";

  return (
    <BottomSheet
      ref={sheetRef}
      snapPoints={['90%']}
      enablePanDownToClose
      onClose={onClose}
      {...sheetKeyboardProps}
      backgroundStyle={{ backgroundColor: Colors.surface }}
      handleIndicatorStyle={{ backgroundColor: Colors.muted }}
    >
      <BottomSheetScrollView contentContainerStyle={{ padding: 24, gap: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <View style={{ gap: 4 }}>
          <Text style={{ color: Colors.text, fontFamily: 'DMSans-Bold', fontSize: 20 }}>{title}</Text>
          <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Regular', fontSize: 13 }}>{intro}</Text>
        </View>

        {!form ? (
          <>
            {photoRow('Nutrition label', panel, setPanel, 'nutrition label')}
            {photoRow('Ingredients (optional)', ingredients, setIngredients, 'ingredients')}
            <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Regular', fontSize: 12 }}>
              Photos go to GRIT's AI provider to be read and aren't kept.
            </Text>
            <Button label={reading ? 'Reading the label…' : 'Read label'} onPress={read} loading={reading} disabled={!panel} />
            <Button label="Type it in instead" variant="ghost" onPress={() => setForm(emptyForm())} />
          </>
        ) : (
          <>
            {(problems.length > 0 || scaled) && (
              <View style={{ backgroundColor: Colors.surface2, borderRadius: 16, padding: 14, gap: 6, borderWidth: 1, borderColor: `${Colors.orange}60` }}>
                {failed && (
                  <Text style={{ color: Colors.text, fontFamily: 'DMSans-Bold', fontSize: 14 }}>
                    {outcomeMessage({ outcome: 'failed', held: false })}
                  </Text>
                )}
                {problems.map((p) => (
                  <Text key={p.code} style={{ color: Colors.text, fontFamily: 'DMSans-Regular', fontSize: 13 }}>• {p.message}</Text>
                ))}
                {scaled && (
                  <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Regular', fontSize: 12 }}>
                    The label only gave values per serving, so they were worked out per 100 g.
                  </Text>
                )}
              </View>
            )}

            <SheetTextInput
              value={form.name}
              onChangeText={(name) => set({ name })}
              placeholder="Product name"
              placeholderTextColor={Colors.muted}
              maxLength={200}
              style={fieldStyle()}
              accessibilityLabel="Product name"
            />
            <SheetTextInput
              value={form.brand}
              onChangeText={(brand) => set({ brand })}
              placeholder="Brand"
              placeholderTextColor={Colors.muted}
              maxLength={200}
              style={fieldStyle()}
              accessibilityLabel="Brand"
            />

            <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Medium', fontSize: 12 }}>Per 100 g</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {LABEL_FIELDS.map((f) => (
                <View key={f.key} style={{ width: '48%' }}>
                  <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Medium', fontSize: 11, marginBottom: 4 }}>
                    {f.label} ({f.unit}){f.required ? '' : ' · optional'}
                  </Text>
                  <SheetTextInput
                    value={form.values[f.key]}
                    onChangeText={(v) => setValue(f.key, v)}
                    keyboardType="decimal-pad"
                    placeholder="–"
                    placeholderTextColor={Colors.muted}
                    style={fieldStyle()}
                    accessibilityLabel={`${f.label} per 100 g, in ${f.unit}`}
                  />
                </View>
              ))}
            </View>

            <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Medium', fontSize: 12 }}>Serving (optional)</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <SheetTextInput
                value={form.servingLabel}
                onChangeText={(servingLabel) => set({ servingLabel })}
                placeholder="e.g. 1 bar"
                placeholderTextColor={Colors.muted}
                maxLength={120}
                style={{ ...fieldStyle(), flex: 2, minWidth: 0 }}
                accessibilityLabel="Serving"
              />
              <SheetTextInput
                value={form.servingGrams}
                onChangeText={(v) => set({ servingGrams: v.replace(/[^0-9.,]/g, '') })}
                keyboardType="decimal-pad"
                placeholder="g"
                placeholderTextColor={Colors.muted}
                style={{ ...fieldStyle(), flex: 1, minWidth: 0 }}
                accessibilityLabel="Serving weight in grams"
              />
            </View>

            {mode === 'add' && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: Colors.text, fontFamily: 'DMSans-Medium', fontSize: 14 }}>Also share with Open Food Facts</Text>
                  <Text style={{ color: Colors.muted, fontFamily: 'DMSans-Regular', fontSize: 12 }}>
                    The free, public food database. Only the product's details go, never yours, under its open licence (ODbL).
                  </Text>
                </View>
                <Switch value={shareOff} onValueChange={setShareOff} accessibilityLabel="Also share with Open Food Facts" />
              </View>
            )}

            <Button label={mode === 'check' ? 'Send my reading' : 'Add product'} onPress={send} loading={sending} />
            {(failed || mode === 'add') && (
              <Button label="Log it just for me" variant="ghost" onPress={logJustForMe} />
            )}
          </>
        )}
      </BottomSheetScrollView>
    </BottomSheet>
  );
}
