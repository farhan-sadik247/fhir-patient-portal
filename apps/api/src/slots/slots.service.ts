import { Injectable } from '@nestjs/common';
import { PractitionerService } from '../fhir/practitioner/practitioner.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type TimeRange, freeSlots, slotsOfDay } from './slots.js';

/** Finds free appointment times. The calculation itself is in slots.ts. */
@Injectable()
export class SlotsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly practitionerService: PractitionerService,
  ) {}

  /**
   * Free slots of one practitioner on one day. 404 for an unknown id.
   *
   * Only a suggestion: someone else can book a slot a second later. The
   * database still has the last word when booking (409).
   */
  async findFree(practitionerId: string, date: string): Promise<TimeRange[]> {
    await this.practitionerService.findById(practitionerId); // throws the 404

    const slots = slotsOfDay(date);
    const booked = await this.prisma.appointment.findMany({
      where: {
        practitionerId,
        status: 'booked',
        // Everything that overlaps the working day.
        start: { lt: slots[slots.length - 1].end },
        end: { gt: slots[0].start },
      },
      select: { start: true, end: true },
    });
    return freeSlots(slots, booked, new Date());
  }
}
