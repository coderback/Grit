import axios from 'axios';
import type { LabelCode } from '../food/label-checks';

/**
 * Sends a product a user added to Open Food Facts, when they agreed to
 * (Phase 8.1). It goes through OFF's product write API under GRIT's app
 * account: OFF_USER_ID and OFF_PASSWORD. Without them nothing is sent and
 * the products wait; OFF_WRITE_URL can point at OFF's test server
 * (https://world.openfoodfacts.net).
 *
 * Nothing that identifies the user is sent: only the product's name,
 * brand, serving, label values and ingredients.
 */

export interface OffProduct {
  barcode: string;
  name: string;
  brand: string | null;
  servingLabel: string | null;
  servingGrams: number | null;
  nutrients: Partial<Record<LabelCode, number>>;
  ingredients: string | null;
}

// GRIT's codes as OFF's nutriment names, with the unit sent
const OFF_NUTRIMENTS: Record<LabelCode, [string, string]> = {
  kcal: ['energy-kcal', 'kcal'],
  protein_g: ['proteins', 'g'],
  carbs_g: ['carbohydrates', 'g'],
  sugars_g: ['sugars', 'g'],
  fat_g: ['fat', 'g'],
  sat_fat_g: ['saturated-fat', 'g'],
  fibre_g: ['fiber', 'g'],
  sodium_mg: ['sodium', 'mg'],
};

export function offConfigured(env: NodeJS.ProcessEnv = process.env) {
  return !!(env.OFF_USER_ID && env.OFF_PASSWORD);
}

/** The form fields OFF's write API takes for a product. */
export function offFields(p: OffProduct): Record<string, string> {
  // GTIN-13, as OFF keys its products (it pads UPC-A codes the same way)
  const fields: Record<string, string> = {
    code: p.barcode,
    product_name: p.name,
    nutrition_data_per: '100g',
    comment: 'Added by a GRIT user from the nutrition label',
  };
  if (p.brand) fields.brands = p.brand;
  if (p.servingGrams) {
    fields.serving_size = p.servingLabel
      ? `${p.servingLabel} (${p.servingGrams} g)`
      : `${p.servingGrams} g`;
  }
  if (p.ingredients) fields.ingredients_text = p.ingredients;
  for (const [code, [name, unit]] of Object.entries(OFF_NUTRIMENTS)) {
    const value = p.nutrients[code as LabelCode];
    if (value === undefined) continue;
    fields[`nutriment_${name}`] = String(value);
    fields[`nutriment_${name}_unit`] = unit;
  }
  return fields;
}

/** True when OFF accepted it. Never throws. */
export async function shareWithOff(
  p: OffProduct,
  env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
  if (!offConfigured(env)) return false;
  const base = (env.OFF_WRITE_URL || 'https://world.openfoodfacts.org').replace(
    /\/+$/,
    '',
  );
  const body = new URLSearchParams({
    ...offFields(p),
    user_id: env.OFF_USER_ID!,
    password: env.OFF_PASSWORD!,
  });
  try {
    const { data } = await axios.post<{ status?: number }>(
      `${base}/cgi/product_jqm2.pl`,
      body.toString(),
      {
        timeout: 15_000,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'GRIT/1.0 (support@gritapp.io)',
        },
      },
    );
    return data?.status === 1;
  } catch {
    return false;
  }
}
