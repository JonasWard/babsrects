import { Button } from '@/Components/ui/button';
import { FolderOpenIcon } from 'lucide-react';
import * as React from 'react';

const OpenGcode: React.FC<{ onOpen: (file: File) => void }> = ({ onOpen }) => {
  const input = React.useRef<HTMLInputElement>(null);

  return (
    <div className='open-gcode'>
      <input
        ref={input}
        type='file'
        hidden
        accept='.gcode,.gco,.g,.nc'
        onChange={(e) => {
          const file = e.target.files[0];
          e.target.value = ''; // so the same file can be opened again
          if (file) onOpen(file);
        }}
      />
      <Button variant='outline' size='sm' className='w-full' onClick={() => input.current.click()}>
        <FolderOpenIcon />
        Open G-code
      </Button>
    </div>
  );
};

export default OpenGcode;
