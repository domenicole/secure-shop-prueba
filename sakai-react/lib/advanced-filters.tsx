'use client';

import { useId, useState } from 'react';
import { FilterMatchMode, FilterOperator } from 'primereact/api';
import { Button } from 'primereact/button';
import type { ColumnFilterElementTemplateOptions } from 'primereact/column';
import type { DataTableFilterMeta } from 'primereact/datatable';
import { InputText } from '@/lib/icon-input';

export function useAdvancedFilters(fields: string[], numeric: string[] = []) {
    function initialFilters(): DataTableFilterMeta {
        return {
            global: { value: null, matchMode: FilterMatchMode.CONTAINS },
            ...Object.fromEntries(fields.map(field => [field, {
                operator: FilterOperator.AND,
                constraints: [{ value: null, matchMode: numeric.includes(field) ? FilterMatchMode.EQUALS : FilterMatchMode.CONTAINS }]
            }]))
        };
    }

    const id = useId();
    const [filters, setFilters] = useState(initialFilters);
    const search = filters.global && 'value' in filters.global ? String(filters.global.value ?? '') : '';
    const header = (
        <div className="flex flex-wrap align-items-center justify-content-between gap-2">
            <Button type="button" label="Limpiar filtros" icon="pi pi-filter-slash" outlined onClick={() => setFilters(initialFilters())} />
            <InputText id={id} type="search" icon="search" aria-label="Buscar en la tabla" placeholder="Buscar en la tabla"
                value={search} onChange={event => {
                    const value = event.target.value;
                    setFilters(current => ({ ...current, global: { value: value || null, matchMode: FilterMatchMode.CONTAINS } }));
                }} />
        </div>
    );

    return { filterDisplay: 'menu' as const, filters, onFilter: (event: { filters: DataTableFilterMeta }) => setFilters(event.filters),
        globalFilterFields: fields, header };
}

export function columnFilter(field: string, label: string, numeric = false) {
    return {
        field, header: label, sortable: true, filter: true, dataType: numeric ? 'numeric' : 'text',
        filterElement: (options: ColumnFilterElementTemplateOptions) => (
            <InputText type={numeric ? 'number' : 'text'} icon={numeric ? 'hashtag' : 'filter'} aria-label={`Filtrar por ${label}`}
                value={options.value ?? ''} onChange={event => {
                    const value = event.target.value;
                    options.filterCallback(value === '' ? null : numeric ? Number(value) : value, options.index);
                }} />
        )
    };
}
