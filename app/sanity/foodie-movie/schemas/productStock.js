export default {
  name: 'productStock',
  title: 'Product stock',
  type: 'document',
  fields: [
    {
      name: 'name',
      title: 'Name',
      type: 'string',
      description:
        'Etiqueta interna (ej. "Coca-Cola Zero 330ml"). Compartida por todas las versiones de idioma del producto.',
      validation: (Rule) => Rule.required(),
    },
    {
      name: 'countInStock',
      title: 'Count in stock',
      type: 'number',
      initialValue: 0,
      validation: (Rule) => Rule.required().integer().min(0),
    },
  ],
  preview: {
    select: { title: 'name', subtitle: 'countInStock' },
    prepare: ({ title, subtitle }) => ({
      title,
      subtitle: `${subtitle ?? 0} in stock`,
    }),
  },
}