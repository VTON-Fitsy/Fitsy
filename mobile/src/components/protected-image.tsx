import { Image, type ImageProps } from 'expo-image';
import { useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { appLanguage } from '@/i18n';
import { useAuth } from '@/providers/auth-provider';
import { apiBaseUrl, protectedImageSource } from '@/services/api-client';
import { useColors } from '@/theme';
import { imagePreviewText, uploadProxyUrl, type ImageWidth } from '../../../src/shared/wardrobe/image-preview';

type Props = Omit<ImageProps, 'source' | 'onError'> & {
  uri: string | null | undefined;
  thumbnailWidth?: ImageWidth;
};

export function ProtectedImage(props: Props) {
  return <ImageAttempt key={props.uri ?? ''} {...props}/>;
}

function ImageAttempt({ uri, thumbnailWidth, style, ...props }: Props) {
  const { session } = useAuth();
  const language = appLanguage();
  const colors = useColors();
  const [attempt, setAttempt] = useState<'initial' | 'proxy' | 'failed'>('initial');
  const proxy = uri ? uploadProxyUrl(uri, apiBaseUrl + '/') : undefined;
  // Expo Web fetches authenticated images for object URLs. Browser CORS can block a signed redirect.
  const useProxy = attempt === 'proxy' || (Platform.OS === 'web' && Boolean(proxy && session?.access_token));
  const path = useProxy ? proxy : uri;
  const width = useProxy ? undefined : thumbnailWidth;
  const source = useMemo(
    () => protectedImageSource(path, session?.access_token, width),
    [path, session?.access_token, width],
  );

  if (!source || attempt === 'failed') {
    return (
      <View style={[style, styles.placeholder, { backgroundColor: colors.groupedBackground }]} accessibilityLiveRegion="polite">
        <Text style={[styles.message, { color: colors.secondaryLabel }]}>{imagePreviewText[language].unavailable}</Text>
      </View>
    );
  }

  return (
    <Image
      key={source.uri}
      {...props}
      source={source}
      style={style}
      onError={() => setAttempt(!useProxy && proxy ? 'proxy' : 'failed')}
    />
  );
}

const styles = StyleSheet.create({
  placeholder: { alignItems: 'center', justifyContent: 'center', padding: 8 },
  message: { fontSize: 13, textAlign: 'center' },
});
