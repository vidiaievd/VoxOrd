import React from 'react';
import { Modal } from 'react-native';
import { SoundCardScreen } from './SoundCardScreen';

/**
 * A sound's card over the step — a tile of the word's «Sounds» view opens it, and Back returns to
 * the step as it was. Until the theory pop-up (T3) is ported, the card is the whole answer.
 */
export function SoundCardModal({
  atomId,
  backLabel,
  onClose,
}: {
  atomId: string | null;
  backLabel: string;
  onClose: () => void;
}) {
  return (
    <Modal visible={atomId !== null} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {atomId !== null ? <SoundCardScreen atomId={atomId} backLabel={backLabel} onBack={onClose} /> : null}
    </Modal>
  );
}
