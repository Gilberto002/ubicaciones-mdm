import { NgModule } from '@angular/core';
import { PreloadAllModules, RouterModule, Routes } from '@angular/router';

const routes: Routes = [
  { path: '', redirectTo: 'ubicaciones', pathMatch: 'full' },
  { path: 'ubicaciones', loadChildren: () => import('./ubicaciones/ubicaciones.module').then(module => module.UbicacionesPageModule) },
  { path: '**', redirectTo: 'ubicaciones' }
];

@NgModule({
  imports: [RouterModule.forRoot(routes, { preloadingStrategy: PreloadAllModules })],
  exports: [RouterModule]
})
export class AppRoutingModule {}
