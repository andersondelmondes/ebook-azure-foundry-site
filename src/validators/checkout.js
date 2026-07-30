const { z } = require('zod');

const cpfRegex = /^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/;

const checkoutSchema = z.object({
  productId: z.string().min(1, 'productId obrigatorio'),
  name: z
    .string()
    .min(2, 'Nome muito curto')
    .max(120, 'Nome muito longo')
    .regex(/^[A-Za-zÀ-ÿ\s.'-]+$/, 'Nome contem caracteres invalidos'),
  email: z.string().email('Email invalido').max(160),
  cpf: z.string().regex(cpfRegex, 'CPF invalido').transform(v => v.replace(/\D/g, '')),
  idempotencyKey: z.string().uuid().optional(),
});

const cardCheckoutSchema = checkoutSchema.extend({
  cardToken: z.string().min(8, 'cardToken obrigatorio'),
  installments: z.number().int().min(1).max(12).optional().default(1),
});

const regenerateSchema = z.object({
  email: z.string().email('Email invalido'),
});

module.exports = { checkoutSchema, cardCheckoutSchema, regenerateSchema };