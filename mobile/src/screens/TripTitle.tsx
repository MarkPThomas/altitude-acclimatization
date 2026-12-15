// Editable trip title (Mark, Dec 15 layout), shared by Current Trip /
// Trip Viewer / Trip Builder. Persisted in kv (TRIP_TITLE_KEY); blank
// resets to the seed name. Screens remount on tab switch, so the title
// reloads fresh in each tab.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { normalizeTripTitle, tripTitleError, TRIP_TITLE_KEY } from '../core/trips.ts';
import { PRIOR_TRIPS } from '../seedPriorTrips.ts';
import { getSetting, setSetting } from '../db.ts';
import { SEED_TRIP } from '../seedPlanned.ts';
import { Btn, colors, s } from '../ui.tsx';

export default function TripTitle({ active }: { active: boolean }) {
  const [title, setTitle] = useState(SEED_TRIP.name);
  const [draft, setDraft] = useState<string | null>(null); // null = not editing
  const load = useCallback(async () => {
    setTitle(normalizeTripTitle(await getSetting(TRIP_TITLE_KEY), SEED_TRIP.name));
  }, []);
  useEffect(() => { if (active) load().catch(() => {}); }, [active, load]);

  if (draft == null) {
    return (
      <View style={[s.row, { alignItems: 'flex-start' }]}>
        <Text style={[s.h1, { flex: 1 }]}>{title}</Text>
        <Pressable onPress={() => setDraft(title)} hitSlop={8}
          style={{ paddingTop: 6 }}>
          <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '600' }}>
            Edit
          </Text>
        </Pressable>
      </View>
    );
  }
  const save = async () => {
    const err = tripTitleError(draft, PRIOR_TRIPS.map(t => t.name), title);
    if (err) { Alert.alert('Title not saved', err); return; }
    const next = normalizeTripTitle(draft, SEED_TRIP.name);
    await setSetting(TRIP_TITLE_KEY, next).catch(() => {});
    setTitle(next);
    setDraft(null);
  };
  return (
    <View style={{ marginBottom: 8 }}>
      <TextInput style={s.input} value={draft} onChangeText={setDraft}
        placeholder={SEED_TRIP.name} placeholderTextColor={colors.muted}
        autoFocus returnKeyType="done" onSubmitEditing={save} />
      <View style={[s.row, { marginTop: 8 }]}>
        <Btn label="Save title" primary onPress={save} />
        <Btn label="Cancel" onPress={() => setDraft(null)} />
      </View>
      <Text style={s.muted}>Blank resets to “{SEED_TRIP.name}”.</Text>
    </View>
  );
}
