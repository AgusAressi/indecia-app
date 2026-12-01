import { Alert, Button, Checkbox, TextInput } from '../../ui';
import { accountChanges, ANONYMIZE_SUPPLIER_NOTE, CONSENT_LABEL, consentDate, parseDebtLimit, validReason, type AccountFormValues, type AnonymizeOffer } from './customers';
import type { PersonSummary } from './peopleApi';

/**
 * F3.1 (RF-CLI-10): interruptor del consentimiento de mensajes, para todos los roles. Se guarda al tocarlo (un pedido
 * por cambio, con la fecha del servidor); A y S ven desde cuándo. La vendedora no recibe la fecha.
 */
export function ConsentSwitch({ person, seller, saving, error, onChange }: { person: PersonSummary; seller: boolean; saving: boolean; error?: string; onChange: (granted: boolean) => void }) {
  const granted = person.messagingConsent === true;
  const since = seller ? null : consentDate(person.messagingConsentAt);
  const status = granted ? (since ? `Aceptado el ${since}.` : 'Aceptado.') : (!seller && since ? `Retirado el ${since}.` : 'Sin consentimiento.');
  return <section className="people-section" aria-labelledby="person-consent-title">
    <h3 id="person-consent-title">Mensajes</h3>
    <Checkbox role="switch" label={CONSENT_LABEL} checked={granted} disabled={saving} aria-describedby="person-consent-status" onChange={event => onChange(event.target.checked)} />
    <p id="person-consent-status" className="people-section-help">{status} Se guarda al cambiarlo. Cargar el correo no alcanza: hace falta este consentimiento.</p>
    {error && <Alert tone="danger" blocking>{error}</Alert>}
  </section>;
}

/**
 * F3.1 (RF-CLI-08/09/11): cuenta corriente, solo A y S (la vendedora nunca la ve: la API tampoco le manda límite ni
 * suspensión). Manda solo lo que cambió, con el motivo; los importes y la validación final los pone el servidor.
 */
export function CustomerAccountSection({ person, values, onChange, onSubmit, saving, error }: { person: PersonSummary; values: AccountFormValues; onChange: (values: AccountFormValues) => void; onSubmit: () => void; saving: boolean; error?: string }) {
  const limit = parseDebtLimit(values.debtLimit);
  const changes = accountChanges(person, values);
  const changed = changes.ok && changes.changed;
  const ready = changed && validReason(values.reason);
  return <section className="people-section" aria-labelledby="person-account-title">
    <h3 id="person-account-title">Cuenta corriente</h3>
    <form className="people-form" onSubmit={event => { event.preventDefault(); if (ready) onSubmit(); }} aria-busy={saving}>
      <fieldset disabled={saving}>
        <Checkbox label="Cuenta corriente habilitada" checked={values.creditEnabled} onChange={event => onChange({ ...values, creditEnabled: event.target.checked })} />
        <div className="people-check-with-help">
          <Checkbox label="Cuenta suspendida" checked={values.creditSuspended} disabled={!values.creditEnabled && !values.creditSuspended} aria-describedby="person-account-suspended-help" onChange={event => onChange({ ...values, creditSuspended: event.target.checked })} />
          <small id="person-account-suspended-help" className="people-section-help">Suspendida: puede comprar al contado y pagar lo que debe, pero no sumar deuda.</small>
        </div>
        <TextInput id="person-account-limit" label="Límite de deuda (opcional)" inputMode="decimal" autoComplete="off" maxLength={20} value={values.debtLimit} onChange={event => onChange({ ...values, debtLimit: event.target.value })}
          description="En pesos, sin puntos de miles: por ejemplo, 30000 o 30000,50. Vacío: sin límite. Si una venta lo supera, se avisa y se puede confirmar igual."
          error={limit.ok ? undefined : limit.error} />
        {changed && <TextInput id="person-account-reason" label="Motivo del cambio" required minLength={3} maxLength={255} value={values.reason} onChange={event => onChange({ ...values, reason: event.target.value })} description="Queda en la auditoría junto con el cambio. No escribas datos de salud." />}
        <div className="people-section-actions"><Button type="submit" variant="primary" disabled={saving || !ready}>{saving ? 'Guardando…' : 'Guardar cuenta corriente'}</Button></div>
      </fieldset>
    </form>
    {error && <Alert tone="danger" blocking>{error}</Alert>}
  </section>;
}

/**
 * F3.1 PR B (`06` 4.8): "Anonimizar cliente", solo A y S (la pantalla pasa `offer` de `anonymizeOffer`; la API igual da
 * 403 a la vendedora). El botón no anonimiza: abre la confirmación, que avisa que no se puede deshacer y pide el motivo.
 */
export function AnonymizeSection({ offer, saving, onAnonymize }: { offer: AnonymizeOffer; saving: boolean; onAnonymize: () => void }) {
  if (offer === 'hidden') return null;
  return <section className="people-section" aria-labelledby="person-anonymize-title">
    <h3 id="person-anonymize-title">Anonimizar cliente</h3>
    {offer === 'supplier'
      ? <Alert tone="info" blocking={false}>{ANONYMIZE_SUPPLIER_NOTE}</Alert>
      : <>
        <p className="people-section-help">Para un pedido del titular de borrar sus datos. Se borran sus datos personales y se conservan sus ventas y cobros. No se puede deshacer.</p>
        <div className="people-section-actions"><Button variant="danger" disabled={saving} onClick={onAnonymize}>Anonimizar cliente…</Button></div>
      </>}
  </section>;
}
