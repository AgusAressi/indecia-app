import { IdCard, Mail, Phone, Tags, Type } from 'lucide-react';
import { Badge, BadgeCell, EmailCell, PhoneCell, TextCell, type ColumnDef } from '../../ui';
import { creditStatus, isAnonymized } from './customers';
import type { PersonSummary } from './peopleApi';

export type PersonColumnKey = 'name' | 'profile' | 'document' | 'phone' | 'email';

/**
 * Mapeo de dominio a celdas; sin sort porque Personas usa páginas del servidor.
 * F3.1 (D-19 (dudas)): la vendedora recibe documento, teléfono y correo en null y ve las pistas enmascaradas
 * ("•••456") como texto, sin enlaces de llamada ni de correo. La suspensión solo llega a A y S.
 */
export function peopleColumns(seller: boolean): ColumnDef<PersonSummary, PersonColumnKey>[] {
  return [
    { key: 'name', header: 'Nombre', icon: Type, width: '220px', cell: person => <span className="flex min-w-0 items-center gap-2"><TextCell value={person.name} />{!person.active && <span className="shrink-0"><Badge color="gray">Inactivo</Badge></span>}{isAnonymized(person) && <span className="shrink-0"><Badge color="gray">Anonimizado</Badge></span>}</span> },
    { key: 'profile', header: 'Perfil', icon: Tags, width: '220px', cell: person => {
      const credit = creditStatus(person);
      return <BadgeCell badges={[
        ...(person.isCustomer ? [{ id: 'customer', label: 'Cliente', color: 'blue' as const }] : []),
        ...(person.isSupplier ? [{ id: 'supplier', label: 'Proveedor', color: 'purple' as const }] : []),
        ...(credit === 'enabled' ? [{ id: 'credit', label: 'Cuenta corriente', color: 'green' as const }] : []),
        ...(credit === 'suspended' ? [{ id: 'credit', label: 'Cuenta corriente suspendida', color: 'orange' as const }] : []),
        ...(!person.isCustomer && !person.isSupplier ? [{ id: 'none', label: 'Sin perfil', color: 'gray' as const }] : []),
      ]} />;
    } },
    { key: 'document', header: 'DNI', icon: IdCard, width: '130px', cell: person => <TextCell value={seller ? person.documentHint ?? null : person.document} /> },
    { key: 'phone', header: 'Teléfono', icon: Phone, width: '160px', cell: person => seller ? <TextCell value={person.phoneHint ?? null} /> : <PhoneCell value={person.phone} /> },
    { key: 'email', header: 'Email', icon: Mail, width: '220px', cell: person => seller ? <TextCell value={person.emailHint ?? null} /> : <EmailCell value={person.email} /> },
  ];
}
