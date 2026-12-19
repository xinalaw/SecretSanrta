/** Публичные данные группы — без секретов. */
export function publicGroup(g) {
  return {
    id: g.id,
    name: g.name,
    description: g.description,
    budget: g.budget,
    exchangeDate: g.exchange_date,
    status: g.status,
    drawnAt: g.drawn_at,
    createdAt: g.created_at,
  };
}

export function giftProgress(participants) {
  return {
    total: participants.length,
    bought: participants.filter((p) => p.gift_status !== 'none').length,
    delivered: participants.filter((p) => p.gift_status === 'delivered').length,
  };
}

export function message(m, myRole) {
  return {
    id: m.id,
    mine: m.sender === myRole,
    body: m.body,
    createdAt: m.created_at,
  };
}
