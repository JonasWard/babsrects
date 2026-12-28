import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** joins class names, the last one wins when two set the same thing */
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
