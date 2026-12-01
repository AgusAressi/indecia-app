import { useCallback, useRef, useState } from 'react';
import { ApiError, errorMessage } from '../../api';
import { anonymizePerson, createPerson, deletePerson, setMessagingConsent, setPersonStatus, updateCustomerAccount, updatePerson, type CustomerAccountInput, type PersonSummary } from './peopleApi';
import { ACCOUNT_NOTHING_TO_UPDATE, anonymizeBody, anonymizeErrorMessage, anonymizeNotice, createPersonBody, SELLER_NOTHING_TO_SAVE, updatePersonBody, type PersonFormValues } from './customers';

type Params = {
  csrfToken: string;
  seller: boolean;
  onExpired: (error: unknown) => void;
  onDone: (notice: string) => void;
};
/** Error de validación de pantalla, con su texto (no viene del servidor). */
class LocalError extends Error {}
type SaveTarget = { mode: 'create' } | { mode: 'edit'; id: string };
/** Dónde se muestra el error: junto al DNI (409 DOCUMENT_TAKEN), en la cuenta corriente, en el consentimiento o abajo del formulario. */
export type PersonErrorField = 'form' | 'document' | 'account' | 'consent';

/** Mutaciones de Personas con CSRF, errores traducidos y bloqueo de doble envío. */
export function usePersonActions({ csrfToken, seller, onExpired, onDone }: Params) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ field: PersonErrorField; text: string } | null>(null);
  // La ref cierra también el intervalo previo al siguiente render de saving.
  const pending = useRef(false);
  const callbacks = useRef({ onExpired, onDone });
  callbacks.current = { onExpired, onDone };
  const clearError = useCallback(() => setError(null), []);

  async function run<T>(mutation: () => Promise<T>, notice: string | ((value: T) => string), field: PersonErrorField = 'form', describe: (failure: unknown) => string = errorMessage): Promise<{ ok: true; value: T } | { ok: false }> {
    if (pending.current) return { ok: false };
    pending.current = true;
    setSaving(true); setError(null);
    try {
      const value = await mutation();
      callbacks.current.onDone(typeof notice === 'string' ? notice : notice(value));
      return { ok: true, value };
    } catch (failure) {
      callbacks.current.onExpired(failure);
      if (failure instanceof ApiError && failure.code === 'DOCUMENT_TAKEN') setError({ field: 'document', text: errorMessage(failure) });
      else if (field === 'account' && failure instanceof ApiError && failure.code === 'NOTHING_TO_UPDATE') setError({ field, text: ACCOUNT_NOTHING_TO_UPDATE });
      else setError({ field, text: failure instanceof LocalError ? failure.message : describe(failure) });
      return { ok: false };
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  async function save(target: SaveTarget, values: PersonFormValues): Promise<boolean> {
    const result = await run(async () => {
      if (target.mode === 'create') { await createPerson(createPersonBody(values, seller), csrfToken); return; }
      const body = updatePersonBody(values, seller);
      if (!body) throw new LocalError(SELLER_NOTHING_TO_SAVE);
      await updatePerson(target.id, body, csrfToken);
    }, target.mode === 'create' && seller ? 'Cliente guardado.' : 'Persona guardada.');
    return result.ok;
  }

  function changeStatus(person: PersonSummary, reason: string): Promise<boolean> {
    return run(async () => {
      if (seller) throw new ApiError(403);
      await setPersonStatus(person.id, !person.active, reason, csrfToken);
    }, 'Estado de persona actualizado.').then(result => result.ok);
  }

  function remove(person: PersonSummary, reason: string): Promise<boolean> {
    return run(async () => {
      if (seller) throw new ApiError(403);
      await deletePerson(person.id, reason, csrfToken);
    }, 'Estado de persona actualizado.').then(result => result.ok);
  }

  /** F3.1: cuenta corriente (A y S). Devuelve la persona actualizada para refrescar la ficha abierta. */
  async function saveAccount(person: PersonSummary, body: CustomerAccountInput): Promise<PersonSummary | null> {
    const result = await run(async () => {
      if (seller) throw new ApiError(403);
      return (await updateCustomerAccount(person.id, body, csrfToken)).person;
    }, 'Cuenta corriente guardada.', 'account');
    return result.ok ? result.value : null;
  }

  /** F3.1 (RF-CLI-10): se guarda al tocar el interruptor; la fecha la pone el servidor. */
  async function changeConsent(person: PersonSummary, granted: boolean): Promise<PersonSummary | null> {
    const result = await run(async () => (await setMessagingConsent(person.id, granted, csrfToken)).person,
      granted ? 'Consentimiento de mensajes guardado.' : 'Consentimiento de mensajes retirado.', 'consent');
    return result.ok ? result.value : null;
  }

  /** F3.1 PR B (`06` 4.8): irreversible, con motivo; los rechazos (deuda, saldo a favor, proveedor, usuario) los da el servidor. */
  function anonymize(person: PersonSummary, reason: string): Promise<boolean> {
    return run(async () => {
      if (seller) throw new ApiError(403);
      return anonymizePerson(person.id, anonymizeBody(reason), csrfToken);
    }, anonymizeNotice, 'form', anonymizeErrorMessage).then(result => result.ok);
  }

  return { saving, error, save, changeStatus, remove, saveAccount, changeConsent, anonymize, clearError };
}

