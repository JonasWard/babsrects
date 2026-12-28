import { Button } from '@/Components/ui/button';
import { FolderOpenIcon } from 'lucide-react';
import * as React from 'react';
import type { Generator } from '../generators';

interface ShapeListProps {
  generators: Generator[];
  selected: string;
  onSelect: (id: string) => void;
  onOpenGcode: (file: File) => void;
}

const ShapeList: React.FC<ShapeListProps> = ({ generators, selected, onSelect, onOpenGcode }) => {
  const input = React.useRef<HTMLInputElement>(null);
  const groups = Array.from(new Set(generators.map((g) => g.group)));

  return (
    <nav className='panel shapes' aria-label='Shapes'>
      <h1>babsrects</h1>
      <div className='shapes-scroll'>
        {groups.map((group) => (
          <section key={group}>
            <h2>{group}</h2>
            {generators
              .filter((g) => g.group === group)
              .map((g) => (
                <button
                  key={g.id}
                  className='shape'
                  aria-current={g.id === selected}
                  onClick={() => onSelect(g.id)}
                >
                  {g.name}
                </button>
              ))}
          </section>
        ))}
      </div>
      <input
        ref={input}
        type='file'
        hidden
        accept='.gcode,.gco,.g,.nc'
        onChange={(e) => {
          const file = e.target.files[0];
          e.target.value = ''; // so the same file can be opened again
          if (file) onOpenGcode(file);
        }}
      />
      <Button variant='outline' size='sm' onClick={() => input.current.click()}>
        <FolderOpenIcon />
        Open G-code
      </Button>
    </nav>
  );
};

export default ShapeList;
