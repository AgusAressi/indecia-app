import { Checkbox, TextInput } from '../../ui';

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
  /** ID que asocia el submit del footer del panel con este formulario. */
  formId: string;
  /** En SELLER se muestra solamente Email. */
  seller: boolean;
  /** En creación se incluyen las casillas Cliente y Proveedor. */
  creating: boolean;
  /** Deshabilita el formulario durante la mutación. */
  saving: boolean;
};

export function PersonForm({ values, onChange, onSubmit, formId, seller, creating, saving }: PersonFormProps) {
  return <form id={formId} className="people-form" onSubmit={event => { event.preventDefault(); onSubmit(); }} aria-busy={saving}>
    <fieldset disabled={saving}>
      {!seller && <>
        <TextInput label="Nombre" id="person-name" required maxLength={191} value={values.name} onChange={event => onChange({ ...values, name: event.target.value })} />
        <TextInput label="Documento" id="person-document" maxLength={40} value={values.document} onChange={event => onChange({ ...values, document: event.target.value })} />
        <TextInput label="Teléfono" id="person-phone" maxLength={80} value={values.phone} onChange={event => onChange({ ...values, phone: event.target.value })} />
        {creating && <>
          <Checkbox label="Cliente" checked={values.isCustomer} onChange={event => onChange({ ...values, isCustomer: event.target.checked })} />
          <Checkbox label="Proveedor" checked={values.isSupplier} onChange={event => onChange({ ...values, isSupplier: event.target.checked })} />
        </>}
      </>}
      <TextInput label="Email" id="person-email" type="email" autoComplete="email" maxLength={254} value={values.email} onChange={event => onChange({ ...values, email: event.target.value })} description="Dejalo vacío si querés quitar el email registrado." />
    </fieldset>
  </form>;
}
