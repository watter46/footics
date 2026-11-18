'use client';

import React from 'react';
import type { ZoneNodeProps } from './zone-polygon-node';
import { ZonePolygonNode } from './zone-polygon-node';
import { ZoneShapeNode } from './zone-shape-node';

export type { ZoneNodeProps as ZoneObjectProps };

export const ZoneObject = React.memo(function ZoneObject(props: ZoneNodeProps) {
  if (props.zone.shapeType === 'polygon') {
    return <ZonePolygonNode {...props} />;
  }

  return <ZoneShapeNode {...props} />;
});
