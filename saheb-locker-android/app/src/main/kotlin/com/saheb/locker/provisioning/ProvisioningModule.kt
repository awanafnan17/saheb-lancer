package com.saheb.locker.provisioning

import dagger.Binds
import dagger.Module
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
abstract class ProvisioningModule {

    @Binds
    @Singleton
    abstract fun bindOwnerStateProvider(
        impl: AndroidOwnerStateProvider
    ): OwnerStateProvider

    @Binds
    @Singleton
    abstract fun bindProvisioningAdminExtrasParser(
        impl: AndroidProvisioningAdminExtrasParser
    ): ProvisioningAdminExtrasParser

    @Binds
    @Singleton
    abstract fun bindProvisioningConfigValidator(
        impl: AndroidProvisioningConfigValidator
    ): ProvisioningConfigValidator

    @Binds
    @Singleton
    abstract fun bindProvisioningStore(
        impl: AndroidProvisioningStore
    ): ProvisioningStore

    @Binds
    @Singleton
    abstract fun bindDevicePolicyInitializer(
        impl: AndroidDevicePolicyInitializer
    ): DevicePolicyInitializer

    @Binds
    @Singleton
    abstract fun bindPostProvisioningWorkScheduler(
        impl: AndroidPostProvisioningWorkScheduler
    ): PostProvisioningWorkScheduler

    @Binds
    @Singleton
    abstract fun bindPostProvisioningCoordinator(
        impl: PostProvisioningCoordinatorImpl
    ): PostProvisioningCoordinator
}
