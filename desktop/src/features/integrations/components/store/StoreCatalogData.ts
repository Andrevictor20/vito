export interface PlanDefinition {
  id: 'pro' | 'ultra';
  name: string;
  badge: string;
  monthlyPrice: number;
  yearlyPrice: number;
  features: string[];
}

export const STORE_PLANS: PlanDefinition[] = [
  {
    id: 'pro',
    name: 'Pro',
    badge: 'Popular',
    monthlyPrice: 29.9,
    yearlyPrice: 249.9,
    features: [
      'Bots e automações ilimitados',
      'Todas as integrações e Vito Finance',
      'Modelos avançados e voz neural',
      'Resumos diários, semanais e mensais',
    ],
  },
  {
    id: 'ultra',
    name: 'Ultra',
    badge: 'Mais completo',
    monthlyPrice: 69.9,
    yearlyPrice: 599.9,
    features: [
      'Tudo do Pro',
      'Modelos de raciocínio mais poderosos',
      'Agentes autônomos 24h',
      'Memória ilimitada e suporte prioritário',
    ],
  },
];

export const formatBrl = (value: number): string =>
  `R$ ${value.toFixed(2).replace('.', ',')}`;

export const DEVICE_PERMISSION_ROWS = [
  { key: 'notifications' as const, label: 'Notificações', desc: 'Lembretes, alertas e aprovações' },
  { key: 'calendar' as const, label: 'Calendário', desc: 'Sincronizar a agenda do aparelho' },
  { key: 'microphone' as const, label: 'Microfone', desc: 'Conversa e comandos por voz' },
  { key: 'contacts' as const, label: 'Contatos', desc: 'Sugerir participantes' },
  { key: 'location' as const, label: 'Localização', desc: 'Trânsito e lugares próximos' },
];

export const NOTIFICATION_CATEGORY_ROWS = [
  { key: 'agenda' as const, label: 'Agenda', desc: 'Eventos e conflitos' },
  { key: 'tarefas' as const, label: 'Tarefas', desc: 'Prazos e atrasos' },
  { key: 'financas' as const, label: 'Finanças', desc: 'Boletos e faturas' },
  { key: 'bots' as const, label: 'Bots', desc: 'Aprovações pendentes' },
  { key: 'resumo' as const, label: 'Resumos', desc: 'Diário às 7h' },
  { key: 'promo' as const, label: 'Novidades e ofertas', desc: 'Opcional' },
];

export const FAQ_ITEMS = [
  {
    q: 'O Vito pode errar?',
    a: 'Sim. Respostas de IA podem conter erros. Revise datas, valores e decisões importantes antes de agir.',
  },
  {
    q: 'Como cancelo a assinatura?',
    a: 'Pelo Google Play, em Pagamentos e assinaturas. O acesso continua até o fim do período pago.',
  },
  {
    q: 'Como excluir minha conta?',
    a: 'Perfil › Privacidade e dados › Excluir minha conta.',
  },
  {
    q: 'O Vito lê meus e-mails?',
    a: 'Somente se você conectar o Gmail, e apenas para ajudar com suas solicitações, boletos, faturas e compromissos. Você pode desconectar quando quiser em Integrações.',
  },
  {
    q: 'Posso mudar o @ de chamamento no WhatsApp?',
    a: 'Sim! Nas configurações do WhatsApp você pode definir seu alias (ex.: @assistente ou @v) — ou pedir pelo chat. O comando @vito continua funcionando como alternativa.',
  },
  {
    q: 'Como falo com o suporte ou solicito dados (LGPD)?',
    a: 'Use o formulário nesta tela, baixe seus dados em JSON em Privacidade e dados ou escreva para vito.assistant.notify@gmail.com.',
  },
];

export const LEGAL_DOCS = {
  priv: {
    title: 'Política de Privacidade',
    subtitle: 'Atualizada em 21 de dezembro de 2026',
    sections: [
      {
        heading: '1. Dados que coletamos',
        body: 'Cadastro (nome, e-mail, telefone opcional), conteúdo criado no app (eventos, tarefas, memórias, finanças, conversas), preferências (tema, aparência do mascote, @alias do WhatsApp) e dados das integrações conectadas.',
      },
      {
        heading: '2. Finalidade e base legal (LGPD)',
        body: 'Operamos o serviço, sincronizamos suas preferências e protegemos sua conta conforme a LGPD (Lei nº 13.709/2018). Não vendemos seus dados nem os usamos para publicidade.',
      },
      {
        heading: '3. Provedores de IA',
        body: 'Com seu consentimento, enviamos apenas o trecho necessário aos provedores de IA configurados para gerar respostas. Senhas e tokens OAuth não são incluídos na exportação.',
      },
      {
        heading: '4. Segurança, retenção e exclusão',
        body: 'Usamos autenticação, comunicação criptografada (HTTPS/TLS) e segregação por usuário. Ao excluir a conta, os dados são removidos em até 30 dias.',
      },
      {
        heading: '5. Seus direitos (Art. 18 da LGPD)',
        body: 'Acesse, corrija, exporte seus dados em JSON ou exclua sua conta pelo app ou em vito.assistant.notify@gmail.com.',
      },
    ],
  },
  terms: {
    title: 'Termos de Uso',
    subtitle: 'Atualizados em 21 de dezembro de 2026',
    sections: [
      {
        heading: '1. Uso do serviço',
        body: 'O Vito é destinado a maiores de 13 anos. Você é responsável pela segurança da conta, pelo conteúdo enviado e pelas ações aprovadas nas integrações.',
      },
      {
        heading: '2. Inteligência artificial',
        body: 'As respostas são geradas por IA, podem conter imprecisões e não constituem aconselhamento financeiro, jurídico ou médico.',
      },
      {
        heading: '3. Integrações de terceiros',
        body: 'Google Calendar, Gmail, WhatsApp e outros apps só são ativados mediante sua autorização e podem ser desconectados a qualquer momento.',
      },
      {
        heading: '4. Planos, encerramento e contato',
        body: 'Planos pagos renovam conforme as regras da loja e podem ser cancelados a qualquer momento. Dúvidas: vito.assistant.notify@gmail.com.',
      },
    ],
  },
  oss: {
    title: 'Licenças de código aberto',
    subtitle: 'Principais tecnologias utilizadas no Vito',
    sections: [
      { heading: 'Go (backend)', body: 'BSD 3-Clause License' },
      { heading: 'React & Vite', body: 'MIT License' },
      { heading: 'Tailwind CSS & Lucide', body: 'MIT / ISC License' },
      { heading: 'Geist / Geist Mono', body: 'SIL Open Font License 1.1' },
      { heading: 'SQLite', body: 'Domínio público' },
    ],
  },
};
