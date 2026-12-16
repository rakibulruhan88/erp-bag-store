import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  createLocationSchema,
  managedLocationListSchema,
  managedLocationSchema,
  updateLocationSchema,
  type CreateLocationInput,
  type ManagedLocation,
  type ManagedLocationList,
  type UpdateLocationInput,
  locationListSchema,
  locationMarksSchema,
  locationSchema,
  PERMISSIONS,
  setLocationMarkSchema,
  type AuthUser,
  type LocationInfo,
  type LocationMarks,
  type SetLocationMarkInput,
} from '@bag-erp/shared';
import { idParam } from '../../common/http/id-param.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import {
  AuthenticatedOnly,
  RequireGlobalPermissions,
  RequirePermissions,
  SecondStepIfSetUp,
} from '../auth/access.decorators.js';
import { LocationsService } from './locations.service.js';

@ApiTags('locations')
@Controller('locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  @RequirePermissions(PERMISSIONS.USER_VIEW)
  @Get()
  @ApiOperation({ operationId: 'listLocations', summary: 'The places the business operates from' })
  @ApiOkResponse({ schema: responseSchema(locationListSchema) })
  async list(): Promise<{ locations: LocationInfo[] }> {
    return { locations: await this.locations.list() };
  }

  /** Everyone signed in reads it: the dots are drawn beside place names on many screens. */
  @AuthenticatedOnly()
  @Get('marks')
  @ApiOperation({ operationId: 'listLocationMarks', summary: "Each place's colour dot" })
  @ApiOkResponse({ schema: responseSchema(locationMarksSchema) })
  marks(): Promise<LocationMarks> {
    return this.locations.marks();
  }

  @RequireGlobalPermissions(PERMISSIONS.SETTINGS_MANAGE)
  @SecondStepIfSetUp()
  @Put(':id/mark')
  @ApiOperation({ operationId: 'setLocationMark', summary: "Change a place's colour dot" })
  @ApiOkResponse({ schema: responseSchema(locationSchema) })
  setMark(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: setLocationMarkSchema }) input: SetLocationMarkInput,
  ): Promise<LocationInfo> {
    return this.locations.setMark(actor, id, input.mark);
  }

  @RequireGlobalPermissions(PERMISSIONS.SETTINGS_MANAGE)
  @Get('manage')
  @ApiOperation({
    operationId: 'listManagedLocations',
    summary: 'Every place, closed ones too, for the settings page',
  })
  @ApiOkResponse({ schema: responseSchema(managedLocationListSchema) })
  async manageable(): Promise<ManagedLocationList> {
    return { locations: await this.locations.manageable() };
  }

  @RequireGlobalPermissions(PERMISSIONS.SETTINGS_MANAGE)
  @SecondStepIfSetUp()
  @Post()
  @HttpCode(200)
  @ApiOperation({ operationId: 'createLocation', summary: 'Add a store, warehouse or factory' })
  @ApiOkResponse({ schema: responseSchema(managedLocationSchema) })
  create(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: createLocationSchema }) input: CreateLocationInput,
  ): Promise<ManagedLocation> {
    return this.locations.create(actor, input);
  }

  @RequireGlobalPermissions(PERMISSIONS.SETTINGS_MANAGE)
  @SecondStepIfSetUp()
  @Patch(':id')
  @ApiOperation({
    operationId: 'updateLocation',
    summary: "Change a place's name, colour or contacts",
  })
  @ApiOkResponse({ schema: responseSchema(managedLocationSchema) })
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateLocationSchema }) input: UpdateLocationInput,
  ): Promise<ManagedLocation> {
    return this.locations.update(actor, id, input);
  }

  @RequireGlobalPermissions(PERMISSIONS.SETTINGS_MANAGE)
  @SecondStepIfSetUp()
  @Post(':id/close')
  @HttpCode(200)
  @ApiOperation({ operationId: 'closeLocation', summary: 'Stop all new work at a place' })
  @ApiOkResponse({ schema: responseSchema(managedLocationSchema) })
  close(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<ManagedLocation> {
    return this.locations.close(actor, id);
  }

  @RequireGlobalPermissions(PERMISSIONS.SETTINGS_MANAGE)
  @SecondStepIfSetUp()
  @Post(':id/reopen')
  @HttpCode(200)
  @ApiOperation({ operationId: 'reopenLocation', summary: 'Open a closed place again' })
  @ApiOkResponse({ schema: responseSchema(managedLocationSchema) })
  reopen(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<ManagedLocation> {
    return this.locations.reopen(actor, id);
  }

  @RequireGlobalPermissions(PERMISSIONS.SETTINGS_MANAGE)
  @SecondStepIfSetUp()
  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deleteLocation',
    summary: 'Delete a place nothing has happened at',
  })
  @ApiNoContentResponse()
  remove(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<void> {
    return this.locations.remove(actor, id);
  }
}
