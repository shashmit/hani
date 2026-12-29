import { router } from 'expo-router';
import { useEffect, useRef, type ComponentRef } from 'react';
import { TextInput } from 'react-native';

import { PillButton } from '@/components/ui/PillButton';
import { Field, Sheet, usePlaceholder, useSheetInput } from '@/components/ui/Sheet';
import { useDraft } from '@/lib/drafts';
import { haptics } from '@/lib/haptics';
import { useSettledFocus } from '@/lib/useSettledFocus';
import { useExpenses } from '@/store/expenses';

import { addPlace, cleanAmount, newPlaceClosed, parseAmount, symbolOf } from './expenseActions';

/** Phone: one more place, and nothing else. Asked for from an expense, that expense gets it. */
export function NewPlaceSheet() {
  const currency = useExpenses((s) => s.currency);
  const placeholder = usePlaceholder();
  const input = useSheetInput();
  const draft = useDraft('place:new', { name: '', amount: '' });
  const nameRef = useSettledFocus();
  const amountRef = useRef<ComponentRef<typeof TextInput>>(null);
  const name = draft.values.name.trim();
  const value = parseAmount(draft.values.amount, currency);
  useEffect(() => newPlaceClosed, []);

  const save = () => {
    if (!name || value === null) {
      haptics.reject();
      (name ? amountRef : nameRef).current?.focus();
      return;
    }
    addPlace(name, value, true);
    haptics.confirm();
    draft.done();
    router.back();
  };

  return (
    <Sheet
      kicker="Money"
      title="New place"
      draft={draft}
      footer={<PillButton label="Add place" icon="check" disabled={!name || value === null} onPress={save} />}
    >
      <Field label="Name">
        <TextInput
          ref={nameRef}
          value={draft.values.name}
          onChangeText={(t) => draft.set({ name: t })}
          placeholder="A shop or habit"
          placeholderTextColor={placeholder}
          style={input}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => amountRef.current?.focus()}
          accessibilityLabel="Name of the place"
        />
      </Field>
      <Field label={`Set aside each month, in ${symbolOf(currency)}`}>
        <TextInput
          ref={amountRef}
          value={draft.values.amount}
          onChangeText={(t) => draft.set({ amount: cleanAmount(t) })}
          placeholder="0"
          placeholderTextColor={placeholder}
          keyboardType="decimal-pad"
          maxLength={14}
          style={input}
          onSubmitEditing={save}
          accessibilityLabel="Amount set aside each month"
        />
      </Field>
    </Sheet>
  );
}
