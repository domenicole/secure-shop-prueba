'use client';

import { useState } from 'react';
import { TabPanel, TabView } from 'primereact/tabview';

export function StatusTabs<T extends { estado?: boolean }>({ rows, children }: { rows: T[]; children: (visible: T[]) => React.ReactNode }) {
    const [activeIndex, setActiveIndex] = useState(0);
    return (
        <TabView activeIndex={activeIndex} onTabChange={event => setActiveIndex(event.index)}>
            <TabPanel header="Activos" leftIcon={<i className="pi pi-check-circle mr-2" aria-hidden="true" />}>
                {activeIndex === 0 && children(rows.filter(row => row.estado !== false))}
            </TabPanel>
            <TabPanel header="Inactivos" leftIcon={<i className="pi pi-ban mr-2" aria-hidden="true" />}>
                {activeIndex === 1 && children(rows.filter(row => row.estado === false))}
            </TabPanel>
        </TabView>
    );
}
