// Scope Templates - Pre-made project configurations
export const SCOPE_TEMPLATES = {
  'project-starter': {
    name: 'Project Starter Template',
    description: 'Standard website with common pages and features (uses default estimate items)',
    pages: [],
    functions: [],
    additionalServices: []
    // This template will use DEFAULT_ESTIMATE_ITEMS from main.js
  },
  'multi-language': {
    name: 'Multi-Language Website',
    description: 'Website with multiple language support',
    pages: [
      { name: 'Home Page', hours: 8, price: 0 },
      { name: 'About Us', hours: 4, price: 0 },
      { name: 'Contact Us', hours: 3, price: 0 },
      { name: 'Products Overview', hours: 6, price: 0 },
      { name: 'Products Individual (Template)', hours: 4, price: 0 }
    ],
    functions: [
      { name: 'Multi-language Setup (4 languages)', hours: 12, price: 0 },
      { name: 'Language Switcher', hours: 3, price: 0 },
      { name: 'CMS Setup', hours: 6, price: 0 },
      { name: 'Mobile Responsive Design', hours: 8, price: 0 }
    ],
    additionalServices: [
      { name: 'Template Selection & Setup', hours: 4, price: 0 },
      { name: 'Hosting & Domain Setup', hours: 2, price: 0 },
      { name: 'Content Localization Assistance', hours: 6, price: 0 }
    ]
  },
  'ecommerce': {
    name: 'E-commerce Website',
    description: 'Online store with product management',
    pages: [
      { name: 'Home Page', hours: 8, price: 0 },
      { name: 'Products Overview', hours: 6, price: 0 },
      { name: 'Product Individual Page', hours: 6, price: 0 },
      { name: 'Shopping Cart', hours: 8, price: 0 },
      { name: 'Checkout', hours: 10, price: 0 },
      { name: 'About Us', hours: 4, price: 0 },
      { name: 'Contact Us', hours: 3, price: 0 }
    ],
    functions: [
      { name: 'Product Management System', hours: 12, price: 0 },
      { name: 'Payment Integration', hours: 10, price: 0 },
      { name: 'Order Management', hours: 8, price: 0 },
      { name: 'Mobile Responsive Design', hours: 8, price: 0 }
    ],
    additionalServices: [
      { name: 'Template Selection & Setup', hours: 4, price: 0 },
      { name: 'Hosting & Domain Setup', hours: 2, price: 0 },
      { name: 'SSL Certificate Setup', hours: 1, price: 0 }
    ]
  },
  'custom': {
    name: 'Custom Project',
    description: 'Build your own scope from scratch',
    pages: [],
    functions: [],
    additionalServices: []
  }
};

// Default estimate categories
export const ESTIMATE_CATEGORIES = [
  'Pages',
  'Functions',
  'Additional Services',
  'Custom'
];

// Helper function to calculate total from template
export function calculateTemplateTotal(template, hourlyRate) {
  let totalHours = 0;
  const allItems = [
    ...(template.pages || []),
    ...(template.functions || []),
    ...(template.additionalServices || [])
  ];
  
  allItems.forEach(item => {
    totalHours += item.hours || 0;
  });
  
  return {
    totalHours,
    totalPrice: totalHours * hourlyRate
  };
}

