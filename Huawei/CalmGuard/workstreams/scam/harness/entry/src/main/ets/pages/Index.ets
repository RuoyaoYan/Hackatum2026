import { BusinessError, commonEventManager } from '@kit.BasicServicesKit';
import { preferences } from '@kit.ArkData';
import { CHECK_EVENT, OPTIN_EVENT, OPTIN_KEY, PREFS_NAME } from '../common/Events';
import { SAFE_NEXT_STEP } from '../scam/ScamCheck';

@Entry
@Component
struct Index {
  @StorageLink('scamHeadline') headline: string = 'No screen checked yet.';
  @StorageLink('scamDetail') detail: string = '';
  @State status: string = 'Tap the button, then switch to the screen you want to check.';
  @State automatic: boolean = false;

  aboutToAppear(): void {
    const store: preferences.Preferences = preferences.getPreferencesSync(getContext(this), { name: PREFS_NAME });
    this.automatic = store.getSync(OPTIN_KEY, false) as boolean;
  }

  private setAutomatic(on: boolean): void {
    this.automatic = on;
    const store: preferences.Preferences = preferences.getPreferencesSync(getContext(this), { name: PREFS_NAME });
    store.putSync(OPTIN_KEY, on);
    store.flush((err: BusinessError) => {
      if (err) {
        this.status = 'The setting could not be saved (' + err.code + ').';
        return;
      }
      commonEventManager.publish(OPTIN_EVENT, () => {});
    });
  }

  build() {
    Column({ space: 20 }) {
      Text('Check this screen')
        .fontSize(30)
        .fontWeight(FontWeight.Bold)
      Text(this.status)
        .fontSize(20)
      Button('Check the next screen in 3 seconds')
        .fontSize(22)
        .height(72)
        .width('100%')
        .onClick(() => {
          this.status = 'Switch to the screen now. Checking in 3 seconds.';
          setTimeout(() => {
            commonEventManager.publish(CHECK_EVENT, (err: BusinessError) => {
              this.status = err ? 'The check could not start (' + err.code + ').' : 'Checked. The result is below.';
            });
          }, 3000);
        })
      Row({ space: 12 }) {
        Text('Check browser pages automatically')
          .fontSize(20)
          .layoutWeight(1)
        Toggle({ type: ToggleType.Switch, isOn: this.automatic })
          .onChange((isOn: boolean) => this.setAutomatic(isOn))
      }
      .width('100%')
      Text(this.headline)
        .fontSize(24)
        .fontWeight(FontWeight.Medium)
      Text(SAFE_NEXT_STEP)
        .fontSize(20)
      Text(this.detail)
        .fontSize(14)
        .fontColor('#555555')
    }
    .padding(24)
    .width('100%')
    .height('100%')
  }
}
