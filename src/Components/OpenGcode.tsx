import { FolderOpenOutlined } from '@ant-design/icons';
import { Button, Upload } from 'antd';
import * as React from 'react';

const OpenGcode: React.FC<{ onOpen: (file: File) => void }> = ({ onOpen }) => (
  <Upload
    className='open-gcode'
    accept='.gcode,.gco,.g,.nc'
    showUploadList={false}
    beforeUpload={(file) => {
      onOpen(file);
      return false;
    }}
  >
    <Button block icon={<FolderOpenOutlined />}>
      Open G-code
    </Button>
  </Upload>
);

export default OpenGcode;
