import { FolderOpenOutlined } from '@ant-design/icons';
import { Button, Upload } from 'antd';
import * as React from 'react';
import type { Generator } from '../generators';

interface ShapeListProps {
  generators: Generator[];
  selected: string;
  onSelect: (id: string) => void;
  onOpenGcode: (file: File) => void;
}

const ShapeList: React.FC<ShapeListProps> = ({ generators, selected, onSelect, onOpenGcode }) => {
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
      <Upload
        accept='.gcode,.gco,.g,.nc'
        showUploadList={false}
        beforeUpload={(file) => {
          onOpenGcode(file);
          return false;
        }}
      >
        <Button block icon={<FolderOpenOutlined />}>
          Open G-code
        </Button>
      </Upload>
    </nav>
  );
};

export default ShapeList;
