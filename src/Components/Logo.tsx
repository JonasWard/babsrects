import * as React from 'react';
import logo from '../assets/jonasward.svg';

const Logo: React.FC = () => (
  <a className='logo' href='https://jonasward.ch'>
    <img src={logo} alt='Jonas Ward' width={107} height={24} />
  </a>
);

export default Logo;
