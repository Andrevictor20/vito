import React from 'react'
import iconsData from '../prototype/icons.json'
import { SvgTree, type SvgNode } from './SvgTree'
import { GmailOfficialLogo, GoogleDriveOfficialLogo } from './GoogleBrandLogos'
import { ProtoUiIcon } from './ProtoUiIcons'

export type AppLogoId = keyof typeof iconsData.LOGO
export type AiLogoId = keyof typeof iconsData.AILOGO
export type BankIconId = keyof typeof iconsData.BANK_ICON

export type BrandGroup = 'app' | 'ai' | 'bank'

export interface BrandLogoProps {
  group: BrandGroup
  id: string
  size?: number
  color?: string
}

const APP_ID_ALIASES: Record<string, string> = {
  google_maps: 'maps',
  microsoft: 'outlook',
}

const APP_VIEWBOX_OVERRIDES: Record<string, string> = {
  maps: '0 0 256 368',
  notion: '-4 -4 264 276',
}

/** Renderiza logos oficiais multi-camada extraídos do protótipo (LOGO, AILOGO, BANK_ICON). */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  group,
  id,
  size = 24,
  color = '#0a0a0a',
}) => {
  const resolvedId = group === 'app' ? APP_ID_ALIASES[id] || id : id

  if (group === 'app' && resolvedId === 'gmail') {
    return <GmailOfficialLogo size={size} />
  }
  if (group === 'app' && resolvedId === 'gdrive') {
    return <GoogleDriveOfficialLogo size={size} />
  }

  const dict = (
    group === 'app'
      ? iconsData.LOGO
      : group === 'ai'
        ? iconsData.AILOGO
        : iconsData.BANK_ICON
  ) as unknown as Record<string, SvgNode | null | undefined>

  const tree = dict[resolvedId]
  if (!tree) {
    if (group === 'app') {
      return <ProtoUiIcon name="extension" size={size} color={color} />
    }
    return null
  }
  const viewBoxOverride = group === 'app' ? APP_VIEWBOX_OVERRIDES[resolvedId] : undefined
  return <SvgTree tree={tree} size={size} color={color} viewBoxOverride={viewBoxOverride} />
}
