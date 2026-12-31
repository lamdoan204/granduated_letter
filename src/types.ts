export interface EventInfo {
  host: string
  date: string
  ceremony: string
  ceremonyEnd?: string
  meeting: string
  school: string
  address: string
  gate: string
  spot: string
  contact: string
  mapUrl: string
  directions: string
  // Legacy route photos: kept in existing data, no longer shown on the invitation.
  gatePhoto: string
  stopPhotos?: string[]
  hallPhoto?: string
  places?: Place[]
  // Legacy dinner invitation: kept in existing data, no longer shown or edited.
  dinner?: Dinner
}

export interface Place {
  kind: 'wait' | 'store' | 'food'
  name: string
  address: string
  mapUrl: string
}

export interface Dinner {
  venue: string
  time: string
  address: string
  mapUrl: string
  note: string
}

export interface Guest {
  id: string
  name: string
  // Optional per-invitation sender; empty falls back to EventInfo.host.
  sender: string
  note: string
  photo: string
  token: string
  sent: boolean
}

export interface Wish {
  id: number
  name: string
  message: string
  createdAt: number
}

export interface State {
  event: EventInfo
  guests: Guest[]
}
