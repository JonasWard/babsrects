import * as React from 'react';
import type { Generator } from '../generators';
import Logo from './Logo';

interface ShapeTabsProps {
  generators: Generator[];
  selected: string;
  onSelect: (id: string) => void;
}

/** the shapes on a phone: a tab for every group, and the shapes of the current one below */
const ShapeTabs: React.FC<ShapeTabsProps> = ({ generators, selected, onSelect }) => {
  const groups = Array.from(new Set(generators.map((g) => g.group)));
  const current = generators.find((g) => g.id === selected).group;
  /** going back to a group shows the shape you left it with */
  const lastOf = React.useRef<Record<string, string>>({});
  const nav = React.useRef<HTMLElement>(null);

  React.useEffect(() => {
    lastOf.current[current] = selected;
    nav.current.querySelectorAll('[aria-current="true"]').forEach((e) => {
      const row = e.parentElement;
      row.scrollTo({ left: (e as HTMLElement).offsetLeft - (row.clientWidth - e.clientWidth) / 2, behavior: 'smooth' });
    });
  }, [current, selected]);

  const openGroup = (group: string) => {
    if (group === current) return;
    const shapes = generators.filter((g) => g.group === group);
    onSelect((shapes.find((g) => g.id === lastOf.current[group]) ?? shapes[0]).id);
  };

  return (
    <nav className='panel shape-tabs' aria-label='Shapes' ref={nav}>
      <header>
        <h1>babsrects</h1>
        <Logo />
      </header>
      <div className='groups'>
        {groups.map((group) => (
          <button key={group} aria-current={group === current} onClick={() => openGroup(group)}>
            {group}
          </button>
        ))}
      </div>
      <div className='group-shapes'>
        {generators
          .filter((g) => g.group === current)
          .map((g) => (
            <button key={g.id} className='shape' aria-current={g.id === selected} onClick={() => onSelect(g.id)}>
              {g.name}
            </button>
          ))}
      </div>
    </nav>
  );
};

export default ShapeTabs;
