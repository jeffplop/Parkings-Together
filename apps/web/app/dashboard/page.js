import { Suspense } from 'react';
import Panel from '../../src/components/panel/Panel';

export const metadata = { title: 'Panel', robots: { index: false } };

export default function PaginaPanel() {
  return (
    <Suspense>
      <Panel />
    </Suspense>
  );
}
