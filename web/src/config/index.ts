const url: string | undefined = import.meta.env.VITE_API_URL

// Sem padrão: um endereço fixo faria o front de uma cópia falar com a API de outra.
if (!url) throw new Error('VITE_API_URL não definida: informe o endereço da API ao subir o front')

export const API_URL = url
