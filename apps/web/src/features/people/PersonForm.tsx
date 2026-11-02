import type { Ref } from 'react';

export type PersonFormValues = {
  name: string;
  document: string;
  phone: string;
  email: string;
  isCustomer: boolean;
  isSupplier: boolean;
};

/** Vista controlada; recibe restricciones y callbacks sin conocer la sesión ni la API. */
export type PersonFormProps = {
  /** Valores editados, propiedad del contenedor. */
  values: PersonFormValues;
  /** Reemplaza los valores controlados. */
  onChange: (values: PersonFormValues) => void;
  /** Envía los valores cuando la validación HTML es válida. */
  onSubmit: () => void;
  /** Solicita cancelar la edición. */
  onCancel: () => void;
  /** En SELLER se muestra solamente Email. */
  seller: boolean;
  /** En creación se incluyen las casillas Cliente y Proveedor. */
  creating: boolean;
  /** Deshabilita el formulario durante la mutación. */
  saving: boolean;
  /** Permite conservar el foco inicial existente en Email. */
  emailInputRef?: Ref<HTMLInputElement>;
};

export function PersonForm({ values, onChange, onSubmit, onCancel, seller, creating, saving, emailInputRef }: PersonFormProps) {
  return <form onSubmit={event => { event.preventDefault(); onSubmit(); }} aria-busy={saving}>
    <fieldset disabled={saving}>
      {!seller && <>
        <label htmlFor="person-name">Nombre</label><input id="person-name" required maxLength={191} value={values.name} onChange={event => onChange({ ...values, name: event.target.value })} />
        <label htmlFor="person-document">Documento</label><input id="person-document" maxLength={40} value={values.document} onChange={event => onChange({ ...values, document: event.target.value })} />
        <label htmlFor="person-phone">Teléfono</label><input id="person-phone" maxLength={80} value={values.phone} onChange={event => onChange({ ...values, phone: event.target.value })} />
        {creating && <>
          <label><input type="checkbox" checked={values.isCustomer} onChange={event => onChange({ ...values, isCustomer: event.target.checked })} /> Cliente</label>
          <label><input type="checkbox" checked={values.isSupplier} onChange={event => onChange({ ...values, isSupplier: event.target.checked })} /> Proveedor</label>
        </>}
      </>}
      <label htmlFor="person-email">Email</label><input ref={emailInputRef} id="person-email" type="email" autoComplete="email" maxLength={254} value={values.email} onChange={event => onChange({ ...values, email: event.target.value })} aria-describedby="person-email-help" />
      <small id="person-email-help" className="people-email-help">Dejalo vacío si querés quitar el email registrado.</small>
      <div className="form-actions"><button type="submit" className="primary-button">{saving ? 'Guardando…' : 'Guardar persona'}</button><button type="button" className="secondary-button" onClick={onCancel}>Cancelar</button></div>
    </fieldset>
  </form>;
}
