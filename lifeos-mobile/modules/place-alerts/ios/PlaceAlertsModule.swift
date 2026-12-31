import CoreLocation
import ExpoModulesCore
import UserNotifications

struct PlaceAlert: Record {
  @Field var id: String = ""
  @Field var title: String = ""
  @Field var body: String = ""
  @Field var latitude: Double = 0
  @Field var longitude: Double = 0
  @Field var radius: Double = 150
  @Field var arrive: Bool = true
  @Field var data: [String: String] = [:]
}

/// expo-notifications can't schedule by place, so this does only that. iOS watches the place itself:
/// LifeOS doesn't have to be open, and it never finds out where you are. Listing, cancelling and taps
/// all go through expo-notifications, by the same id.
public class PlaceAlertsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PlaceAlerts")

    AsyncFunction("schedule") { (alert: PlaceAlert, promise: Promise) in
      let center = CLLocationCoordinate2D(latitude: alert.latitude, longitude: alert.longitude)
      let region = CLCircularRegion(center: center, radius: alert.radius, identifier: alert.id)
      region.notifyOnEntry = alert.arrive
      region.notifyOnExit = !alert.arrive

      let content = UNMutableNotificationContent()
      content.title = alert.title
      content.body = alert.body
      content.sound = .default
      content.userInfo = alert.data

      let trigger = UNLocationNotificationTrigger(region: region, repeats: true)
      let request = UNNotificationRequest(identifier: alert.id, content: content, trigger: trigger)
      UNUserNotificationCenter.current().add(request) { error in
        if let error = error {
          promise.reject("ERR_PLACE_ALERT", error.localizedDescription)
        } else {
          promise.resolve(nil)
        }
      }
    }
  }
}
