import { useCallback, useRef, useState } from 'react';
import { ApiError, errorMessage } from '../../api';
import { createPerson, deletePerson, setPersonStatus, updatePerson, type PersonSummary } from './peopleApi';
import type { PersonFormValues } from './PersonForm';

type Params = {
  csrfToken: string;
  seller: boolean;
  onExpired: (error: unknown) => void;
  onDone: (notice: string) => void;
};
type SaveTarget = { mode: 'create' } | { mode: 'edit'; id: string };

/** Mutaciones de Personas con CSRF, errores traducidos y bloqueo de doble envío. */
export function usePersonActions({ csrfToken, seller, onExpired, onDone }: Params) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // La ref cierra también el intervalo previo al siguiente render de saving.
  const pending = useRef(false);
  const callbacks = useRef({ onExpired, onDone });
  callbacks.current = { onExpired, onDone };
  const clearError = useCallback(() => setError(''), []);

  async function run(mutation: () => Promise<void>, notice: string): Promise<boolean> {
    if (pending.current) return false;
    pending.current = true;
    setSaving(true); setError('');
    try {
      await mutation();
      callbacks.current.onDone(notice);
      return true;
    } catch (failure) {
      callbacks.current.onExpired(failure);
      setError(errorMessage(failure));
      return false;
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  function save(target: SaveTarget, values: PersonFormValues): Promise<boolean> {
    return run(async () => {
      const email = values.email.trim() || null;
      if (seller) {
        if (target.mode === 'create') throw new ApiError(403);
        await updatePerson(target.id, { email }, csrfToken);
        return;
      }
      const input = { name: values.name, document: values.document || null, phone: values.phone || null, email };
      if (target.mode === 'create') await createPerson({ ...input, isCustomer: values.isCustomer, isSupplier: values.isSupplier }, csrfToken);
      else await updatePerson(target.id, input, csrfToken);
    }, 'Persona guardada.');
  }

  function changeStatus(person: PersonSummary, reason: string): Promise<boolean> {
    return run(async () => {
      if (seller) throw new ApiError(403);
      await setPersonStatus(person.id, !person.active, reason, csrfToken);
    }, 'Estado de persona actualizado.');
  }

  function remove(person: PersonSummary, reason: string): Promise<boolean> {
    return run(async () => {
      if (seller) throw new ApiError(403);
      await deletePerson(person.id, reason, csrfToken);
    }, 'Estado de persona actualizado.');
  }

  return { saving, error, save, changeStatus, remove, clearError };
}
