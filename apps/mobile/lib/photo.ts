import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { notify } from '@/lib/confirm';

/** Photos are shrunk before upload: plenty for the model, a few hundred kB. */
export const PHOTO_WIDTH = 1024;

export interface PickedPhoto {
  uri: string;
  base64: string;
}

/**
 * A photo from the camera or the library, resized to PHOTO_WIDTH and
 * re-encoded as JPEG. Null if the user cancelled or something went wrong
 * (they're told what).
 */
export async function pickPhoto(fromCamera: boolean): Promise<PickedPhoto | null> {
  try {
    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        notify('Camera is off', 'Allow camera access for GRIT in Settings, or choose a photo instead.');
        return null;
      }
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
    const picked = fromCamera
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
    if (picked.canceled || !picked.assets?.[0]) return null;
    const asset = picked.assets[0];
    const resize = !asset.width || asset.width > PHOTO_WIDTH ? [{ resize: { width: PHOTO_WIDTH } }] : [];
    const image = await manipulateAsync(asset.uri, resize, { compress: 0.7, format: SaveFormat.JPEG, base64: true });
    if (!image.base64) throw new Error('Could not read that photo.');
    return { uri: image.uri, base64: image.base64 };
  } catch (err: any) {
    notify("Couldn't use that photo", err?.message ?? 'Try another one.');
    return null;
  }
}
