// Smaller pieces of the recipe page: the scoreboard numbers, servings stepper, tags, and adding a video or link.
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { canUseInstagramLogin, isInstagramConnected } from '../../instagram';
import { normalizeTag } from '../../search';
import { fonts, radius, useTheme } from '../../theme';
import { Body, Button, Card, Display, Icon, Label, SectionHeader, tap } from '../../ui';

// Shown when Instagram hid the post. Connecting usually fixes it.
export function InstagramHelp({
  hasCaption,
  onConnect,
  onRetry,
}: {
  hasCaption: boolean;
  onConnect: () => void;
  onRetry: () => void;
}) {
  const [connected, setConnected] = useState<boolean | null>(null);
  useEffect(() => {
    isInstagramConnected().then(setConnected);
  }, []);
  if (connected === null || !canUseInstagramLogin()) return null;
  return (
    <Card style={{ marginTop: 20 }}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Icon name="logo-instagram" />
        <Body style={{ flex: 1, fontSize: 15, lineHeight: 21 }}>
          {connected
            ? `Instagram didn't give the ${hasCaption ? 'video' : 'caption'} this time. Try again, or paste the caption below.`
            : `Instagram hid this post's ${hasCaption ? 'video' : 'caption and video'}. Connect your Instagram once and the app can read Reels you share.`}
        </Body>
      </View>
      {connected ? (
        <Button title="Try again" icon="refresh" variant="outline" onPress={onRetry} style={{ marginTop: 14 }} />
      ) : (
        <Button title="Connect Instagram" icon="logo-instagram" onPress={onConnect} style={{ marginTop: 14 }} />
      )}
    </Card>
  );
}

// Shown on a video recipe the AI couldn't watch: made from the caption alone, or with nothing to read at all.
// Downloading from the link doesn't always work, so the video can be saved there and added here instead.
export function VideoHelp({
  noCaption,
  adding,
  onAddVideo,
}: {
  noCaption: boolean; // nothing to make a recipe from yet
  adding: boolean;
  onAddVideo: () => void;
}) {
  return (
    <Card style={{ marginTop: 20 }}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Icon name="videocam-outline" />
        <Body style={{ flex: 1, fontSize: 15, lineHeight: 21 }}>
          {noCaption
            ? "There's no caption to read. Add the video so the AI can watch it, or paste the caption below."
            : 'This recipe was made from the caption alone. Add the video so the AI can watch it too.'}
        </Body>
      </View>
      <Body muted style={{ fontSize: 13, lineHeight: 19, marginTop: 10 }}>
        In TikTok tap Share, then Save video. In Instagram tap Share, then Download. Then tap Add the video and pick it.
      </Body>
      <Button
        title={adding ? 'Adding…' : 'Add the video'}
        icon="videocam-outline"
        variant="outline"
        onPress={onAddVideo}
        disabled={adding}
        style={{ marginTop: 14 }}
      />
    </Card>
  );
}

// On a recipe made from a video file alone: the post's link, so the creator is credited and the video can be
// opened again.
export function PostLinkCard({ onSave }: { onSave: (url: string) => Promise<string | null> }) {
  const { c } = useTheme();
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    setError(await onSave(url.trim()).finally(() => setSaving(false)));
  }
  return (
    <Card style={{ marginTop: 20 }}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Icon name="link" />
        <Body style={{ flex: 1, fontSize: 15, lineHeight: 21 }}>
          Where is this video from? Paste the post's link to credit the creator.
        </Body>
      </View>
      <TextInput
        style={[styles.tagInput, { backgroundColor: c.surface, borderColor: c.border, color: c.text }]}
        value={url}
        onChangeText={(t) => {
          setUrl(t);
          setError(null);
        }}
        placeholder="https://www.tiktok.com/…"
        placeholderTextColor={c.textFaint}
        autoCapitalize="none"
        autoComplete="off"
        importantForAutofill="no"
        textContentType="none"
        returnKeyType="done"
        onSubmitEditing={save}
      />
      {error && <Body style={{ color: c.danger, fontSize: 14, marginTop: 8 }}>{error}</Body>}
      <Button
        title={saving ? 'Saving…' : 'Save link'}
        variant="outline"
        onPress={save}
        disabled={saving || !url.trim()}
        style={{ marginTop: 12 }}
      />
    </Card>
  );
}

// Tap a tag to see every recipe with it; Edit to add or remove tags.
export function Tags({
  tags,
  allTags,
  onChange,
  onPress,
}: {
  tags: string[];
  allTags: string[];
  onChange: (tags: string[]) => void;
  onPress: (tag: string) => void;
}) {
  const { c } = useTheme();
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState('');
  const typed = normalizeTag(input);
  const suggestions = allTags.filter((t) => !tags.includes(t) && (!typed || t.startsWith(typed))).slice(0, 8);

  function add(tag: string) {
    const t = normalizeTag(tag);
    if (t && !tags.includes(t)) onChange([...tags, t]);
    setInput('');
  }

  return (
    <View>
      <SectionHeader
        title="Tags"
        right={
          <Pressable
            onPress={() => {
              tap();
              if (editing && typed) add(typed);
              setEditing(!editing);
            }}
            hitSlop={10}
          >
            <Label>{editing ? 'Done' : tags.length ? 'Edit' : 'Add'}</Label>
          </Pressable>
        }
      />
      <View style={styles.tagWrap}>
        {tags.map((t) =>
          editing ? (
            <Pressable
              key={t}
              onPress={() => {
                tap();
                onChange(tags.filter((x) => x !== t));
              }}
              style={[styles.tag, { backgroundColor: c.inverse, borderColor: c.inverse }]}
              accessibilityLabel={`Remove ${t}`}
            >
              <Label style={{ color: c.onInverse }}>#{t}</Label>
              <Icon name="close" size={16} color={c.onInverse} />
            </Pressable>
          ) : (
            <Pressable
              key={t}
              onPress={() => {
                tap();
                onPress(t);
              }}
              style={[styles.tag, { borderColor: c.border }]}
            >
              <Label style={{ color: c.text }}>#{t}</Label>
            </Pressable>
          ),
        )}
        {!editing && tags.length === 0 && (
          <Body muted style={{ fontSize: 14 }}>
            No tags yet.
          </Body>
        )}
      </View>
      {editing && (
        <>
          <TextInput
            style={[styles.tagInput, { backgroundColor: c.surface, borderColor: c.border, color: c.text }]}
            placeholder="Add a tag, e.g. dinner"
            placeholderTextColor={c.textFaint}
            value={input}
            onChangeText={setInput}
            onSubmitEditing={() => add(input)}
            submitBehavior="submit"
            returnKeyType="done"
            autoCapitalize="none"
            autoFocus={tags.length === 0}
          />
          {suggestions.length > 0 && (
            <View style={[styles.tagWrap, { marginTop: 10 }]}>
              {suggestions.map((t) => (
                <Pressable
                  key={t}
                  onPress={() => {
                    tap();
                    add(t);
                  }}
                  style={[styles.tag, { borderColor: c.border, borderStyle: 'dashed' }]}
                >
                  <Icon name="add" size={16} color={c.textMuted} />
                  <Label muted>{t}</Label>
                </Pressable>
              ))}
            </View>
          )}
        </>
      )}
    </View>
  );
}

// More or fewer servings: every amount in the ingredients and the method follows.
// When the recipe says how many it serves you pick a number of servings; otherwise a multiple (½×, 2×...).
export function Servings({ base, scale, onChange }: { base: number | null; scale: number; onChange: (scale: number) => void }) {
  const { c } = useTheme();
  const step = base ? 1 / base : 0.5;
  const min = base ? 1 / base : 0.5;
  const value = base ? `${+(base * scale).toFixed(1)}` : `×${+scale.toFixed(2)}`;
  const set = (next: number) => {
    tap();
    onChange(Math.round(Math.max(min, Math.min(next, 20)) * 1000) / 1000);
  };
  return (
    <View style={[styles.servings, { borderColor: c.border }]}>
      <View style={{ flex: 1 }}>
        <Label style={{ fontSize: 15 }}>{base ? 'Servings' : 'Amount'}</Label>
        <Body muted style={{ fontSize: 13 }}>
          {scale === 1 ? 'As in video' : `Scaled ×${+scale.toFixed(2)}`}
        </Body>
      </View>
      {scale !== 1 && (
        <Pressable onPress={() => set(1)} hitSlop={8} style={{ marginRight: 6 }}>
          <Label muted>Reset</Label>
        </Pressable>
      )}
      <Pressable
        onPress={() => set(scale - step)}
        disabled={scale <= min + 1e-9}
        style={[styles.stepper, { borderColor: c.border, opacity: scale <= min + 1e-9 ? 0.35 : 1 }]}
        accessibilityLabel="Fewer"
      >
        <Icon name="remove" size={20} />
      </Pressable>
      <Display size={30} style={{ fontFamily: fonts.displayUpright, minWidth: 48, textAlign: 'center' }}>
        {value}
      </Display>
      <Pressable onPress={() => set(scale + step)} style={[styles.stepper, { borderColor: c.border }]} accessibilityLabel="More">
        <Icon name="add" size={20} />
      </Pressable>
    </View>
  );
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Display size={30} style={{ fontFamily: fonts.displayUpright }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Display>
      <Label muted style={{ fontSize: 12, marginTop: 2 }}>
        {label}
      </Label>
    </View>
  );
}

const styles = StyleSheet.create({
  servings: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  stepper: { width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  tagWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    height: 36,
  },
  tagInput: {
    marginTop: 14,
    borderRadius: radius.input,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    height: 48,
    fontFamily: fonts.body,
    fontSize: 16,
  },
  stat: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
});
