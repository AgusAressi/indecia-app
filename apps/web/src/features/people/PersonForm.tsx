import { Alert, Checkbox, TextInput } from '../../ui';
import { CONSENT_LABEL, CONSENT_LEGEND, CONSENT_LEGEND_TITLE, consentLegendView, personFormFields, type PersonFormValues } from './customers';

export type { PersonFormValues } from './customers';

/** Vista controlada; recibe restricciones y callbacks sin conocer la sesión ni la API. */
export type PersonFormProps = {
  /** Valores editados, propiedad del contenedor. */
  values: PersonFormValues;
  /** Reemplaza los valores controlados. */
  onChange: (values: PersonFormValues) => void;
  /** Envía los valores cuando la validación HTML es válida. */
  onSubmit: () => void;
  /** ID que asocia el submit del footer del panel con este formulario. */
  formId: string;
  /** SELLER: en el alta, solo un cliente; al editar, teléfono y correo sin ver los actuales (`personFormFields`). */
  seller: boolean;
  /** En creación se incluyen las casillas Cliente y Proveedor (A y S) y el consentimiento. */
  creating: boolean;
  /** Deshabilita el formulario durante la mutación. */
  saving: boolean;
  /** F3.1: 409 DOCUMENT_TAKEN, junto al campo DNI. */
  documentError?: string;
  /** F3.1: pistas enmascaradas de la vendedora al editar ("•••111"). */
  hints?: { phone?: string | null; email?: string | null };
};

export function PersonForm({ values, onChange, onSubmit, formId, seller, creating, saving, documentError, hints }: PersonFormProps) {
  const fields = personFormFields({ seller, creating, isCustomer: values.isCustomer });
  const keep = fields.blankKeepsContact;
  const legend = consentLegendView(values.messagingConsent);
  return <form id={formId} className="people-form" onSubmit={event => { event.preventDefault(); onSubmit(); }} aria-busy={saving}>
    <fieldset disabled={saving}>
      {fields.name && <TextInput label="Nombre" id="person-name" required maxLength={191} value={values.name} onChange={event => onChange({ ...values, name: event.target.value })} />}
      {fields.document && <TextInput label="DNI (opcional)" id="person-document" maxLength={40} autoComplete="off" value={values.document} onChange={event => onChange({ ...values, document: event.target.value })} description="Con o sin puntos. No puede repetirse entre personas." error={documentError} />}
      {fields.phone && <TextInput label={keep ? 'Teléfono nuevo' : 'Teléfono'} id="person-phone" type="tel" maxLength={80} value={values.phone} onChange={event => onChange({ ...values, phone: event.target.value })}
        placeholder={keep && hints?.phone ? `Actual: ${hints.phone}` : undefined} description={keep ? 'Dejalo vacío para no cambiarlo.' : undefined} />}
      {fields.email && <TextInput label={keep ? 'Email nuevo' : 'Email'} id="person-email" type="email" autoComplete="email" maxLength={254} value={values.email} onChange={event => onChange({ ...values, email: event.target.value })}
        placeholder={keep && hints?.email ? `Actual: ${hints.email}` : undefined}
        description={keep ? 'Dejalo vacío para no cambiarlo.' : creating ? undefined : 'Dejalo vacío si querés quitar el email registrado.'} />}
      {fields.profiles && <>
        <Checkbox label="Cliente" checked={values.isCustomer} onChange={event => onChange({ ...values, isCustomer: event.target.checked, messagingConsent: event.target.checked && values.messagingConsent })} />
        <Checkbox label="Proveedor" checked={values.isSupplier} onChange={event => onChange({ ...values, isSupplier: event.target.checked })} />
      </>}
      {fields.consent && <div className="people-consent">
        <Checkbox label={CONSENT_LABEL} checked={values.messagingConsent} aria-describedby="person-consent-legend" onChange={event => onChange({ ...values, messagingConsent: event.target.checked })} />
        <div id="person-consent-legend">
          {legend === 'highlighted'
            ? <Alert tone="info" blocking={false} title={CONSENT_LEGEND_TITLE}><p>{CONSENT_LEGEND}</p></Alert>
            : <p className="people-consent-legend"><strong>{CONSENT_LEGEND_TITLE}.</strong> {CONSENT_LEGEND}</p>}
        </div>
      </div>}
    </fieldset>
  </form>;
}
