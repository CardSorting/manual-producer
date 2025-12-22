import React from 'react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Loader2 } from 'lucide-react';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({ 
  className, 
  variant = 'primary', 
  size = 'md', 
  isLoading = false,
  children,
  disabled,
  ...props 
}) => {
  const baseStyles = "inline-flex items-center justify-center rounded-lg font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none gap-2";
  
  const variants = {
    primary: "bg-gray-900 text-white hover:bg-gray-800 disabled:bg-gray-400 shadow-md hover:shadow-lg",
    secondary: "bg-gray-200 text-gray-900 hover:bg-gray-300 disabled:bg-gray-100",
    outline: "border-2 border-gray-900 text-gray-900 hover:bg-gray-50 disabled:border-gray-300 disabled:text-gray-300",
    ghost: "hover:bg-slate-100 text-slate-700",
    danger: "text-red-600 border border-red-300 hover:bg-red-50 hover:border-red-400",
  };

  const sizes = {
    sm: "h-9 px-3 text-xs",
    md: "h-11 px-6 py-3", // Matching the "Default: px-6 py-3" from guide, roughly h-11/12
    lg: "h-14 px-8 text-lg",
  };

  return (
    <button
      className={cn(baseStyles, variants[variant], sizes[size], className)}
      disabled={isLoading || disabled}
      {...props}
    >
      {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
      {isLoading ? 'Processing...' : children}
    </button>
  );
};